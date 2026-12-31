"""Backfill official GitHub asset digests without changing release or observation time."""
import gzip
import json
import re
import time
from scripts.collect import query_github
from server.store import ROOT, valid, featured

FILE = ROOT / 'data/observations.json.gz'


def apply(record, repo):
    release = record.get('release') or {}
    remote = (repo or {}).get('latestRelease')
    if not remote or repo['isPrivate'] or not record.get('nodeId') or repo['id'] != record['nodeId']:
        return 0
    if remote['isDraft'] or remote['isPrerelease'] or release.get('tag_name') != remote['tagName']:
        return 0
    files = {(a['downloadUrl'],a['name'],a['size']): a.get('digest') for a in remote['releaseAssets']['nodes']}
    updated = 0
    for a in release['assets']:
        digest = files.get((a['browser_download_url'],a['name'],a['size']))
        if not a.get('digest') and re.fullmatch('sha256:[a-f0-9]{64}',digest or ''):
            a['digest'] = digest
            updated += 1
    return updated


def sync(batch=40):
    records = json.loads(gzip.decompress(FILE.read_bytes()))
    editors = {d['id'].lower() for d in featured()}
    keys = [k for k,r in records.items() if valid(k) and
            any(not a.get('digest') for a in (r.get('release') or {}).get('assets',[]))
            and time.time()-r.get('digestChecked',0)>86400]
    keys.sort(key=lambda k:(k not in editors,-records[k].get('stars',0)))
    for start in range(0,len(keys),batch):
        part = keys[start:start+batch]
        q = ['query {rateLimit{remaining cost}']
        for i,key in enumerate(part):
            owner,name=key.split('/')
            q.append(f'r{i}:repository(owner:"{owner}",name:"{name}"){{... ReleaseInfo}}')
        q.append('} fragment ReleaseInfo on Repository {id isPrivate latestRelease{tagName isDraft isPrerelease releaseAssets(first:100){nodes{downloadUrl name size digest}}}}')
        data=query_github(' '.join(q),partial=True)
        if not data:
            break
        count=0
        for i,k in enumerate(part):
            alias=f'r{i}'
            if alias in data.get('unavailable',()) or not data.get(alias):
                continue
            count+=apply(records[k],data[alias])
            records[k]['digestChecked']=int(time.time())
        tmp=FILE.with_suffix('.tmp')
        tmp.write_bytes(gzip.compress(json.dumps(records,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode(),mtime=0))
        tmp.replace(FILE)
        print(start+len(part),len(keys),count,data['rateLimit'],flush=True)
        if data['rateLimit']['remaining']<250:break
        time.sleep(1)


if __name__=='__main__':
    sync()
