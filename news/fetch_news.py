# -*- coding: utf-8 -*-
"""FA 뉴스 제목·매체·링크를 구글 뉴스 RSS에서 모아 site/news.js 로 쓴다(본문은 가져오지 않음).
GitHub Actions(.github/workflows/news.yml)가 30분마다 돌린다. 표준 라이브러리만 쓴다.
사용: python news/fetch_news.py
"""
import json, os, re, time, urllib.parse, urllib.request, datetime
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DAYS, MAX = 21, 300
BASEBALL = re.compile(r'FA|프로야구|KBO|보상선수|보호선수|샐러리캡|계약|잔류|이적|구단|야구')


def fa_names():
    s = open(os.path.join(ROOT, 'site/data.js'), encoding='utf-8').read()
    d = json.loads(s[s.index('=') + 1:s.rindex(';')])
    return [f['name'] for f in d.get('fa', []) if f.get('approved', True)]


def rss(q):
    url = 'https://news.google.com/rss/search?' + urllib.parse.urlencode({'q': q + ' when:14d', 'hl': 'ko', 'gl': 'KR', 'ceid': 'KR:ko'})
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (news title feed)'})
    with urllib.request.urlopen(req, timeout=30) as r:
        root = ET.fromstring(r.read())
    for it in root.iter('item'):
        title = (it.findtext('title') or '').strip()
        src = (it.findtext('source') or '').strip()
        if src and title.endswith(' - ' + src):
            title = title[:-len(src) - 3]
        try:
            pub = parsedate_to_datetime(it.findtext('pubDate')).astimezone(datetime.timezone.utc)
        except Exception:
            continue
        yield {'title': title, 'link': it.findtext('link'), 'source': src, 'published': pub.isoformat().replace('+00:00', 'Z')}


def main():
    names = fa_names()
    now = datetime.datetime.now(datetime.timezone.utc)
    out = os.path.join(ROOT, 'site/news.js')
    items = {}
    if os.path.exists(out):  # 이전 것 이어 붙이기
        s = open(out, encoding='utf-8').read()
        try:
            for i in json.loads(s[s.index('=') + 1:s.rindex(';')])['items']:
                items[re.sub(r'\W', '', i['title'])] = i
        except Exception:
            pass
    fails = 0
    for q in ['프로야구 FA 계약', 'KBO 보상선수', 'KBO 샐러리캡'] + [f'"{n}" FA 프로야구' for n in names]:
        try:
            for i in rss(q):
                if BASEBALL.search(i['title']):
                    items.setdefault(re.sub(r'\W', '', i['title']), i)
        except Exception as e:
            fails += 1
            print('실패', q, e)
        time.sleep(1.5)
    keep = []
    for i in items.values():
        if (now - datetime.datetime.fromisoformat(i['published'].replace('Z', '+00:00'))).days > DAYS:
            continue
        i['players'] = [n for n in names if n in i['title']]
        keep.append(i)
    keep.sort(key=lambda i: i['published'], reverse=True)
    assert fails < 5 or keep, '뉴스를 거의 못 가져왔습니다'
    data = {'updated': now.isoformat().replace('+00:00', 'Z'), 'items': keep[:MAX]}
    with open(out, 'w', encoding='utf-8') as f:
        f.write('window.NEWS=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print('뉴스', len(data['items']), '건 / 선수 표시', sum(1 for i in keep if i['players']))


if __name__ == '__main__':
    main()
