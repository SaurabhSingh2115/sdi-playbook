#!/usr/bin/env python3
"""Fetch authoritative pages and print short evidence snippets for fact-check claims.

Usage: python3 verify.py [id-substring ...]
Output is also appended to verify_out.txt next to this script.
"""
import concurrent.futures as cf
import html
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"

# (id, url, [regexes], note)
TARGETS = [
    ("dean-ladis-2009", "https://brenocon.com/dean_perf.html",
     [r"Mutex lock/unlock[^<\n]{0,40}", r"Compress 1K bytes[^<\n]{0,60}", r"Read 1 MB sequentially from disk[^<\n]{0,40}"], "Jeff Dean numbers as transcribed from LADIS 2009"),
    ("uuid-collision", "https://en.wikipedia.org/wiki/Universally_unique_identifier?action=raw",
     [r"[^.\n]{0,160}2\.71 quintillion[^.\n]{0,200}\.", r"[^.\n]{0,80}1 billion UUIDs per second[^.\n]{0,120}\."], "UUIDv4 collision odds"),
    ("google-dynamic-rendering", "https://developers.google.com/search/docs/crawling-indexing/javascript/dynamic-rendering",
     [r"[^.]{0,140}workaround[^.]{0,200}\.", r"[^.]{0,100}not a (long-term|recommended)[^.]{0,160}\."], "Dynamic rendering status"),
    ("discord-scylla", "https://discord.com/blog/how-discord-stores-trillions-of-messages",
     [r"[^.]{0,160}ScyllaDB[^.]{0,200}\.", r"[^.]{0,120}trillions of messages[^.]{0,160}\."], "Discord moved Cassandra -> ScyllaDB"),
    ("fcm-legacy-shutdown", "https://firebase.google.com/docs/cloud-messaging/migrate-v1",
     [r"[^.]{0,200}(deprecated|shut ?down|removed)[^.]{0,220}\.", r"[^.]{0,120}OAuth 2\.0[^.]{0,200}\."], "FCM legacy HTTP API removal"),
    ("googl-shutdown", "https://developers.googleblog.com/en/google-url-shortener-links-will-no-longer-be-available/",
     [r"[^.]{0,200}August 25(th)?,? 2025[^.]{0,240}\.", r"[^.]{0,200}(actively used|no activity|preserv)[^.]{0,240}\."], "goo.gl link shutdown"),
    ("cloudflare-network", "https://www.cloudflare.com/network/",
     [r"[^.<>]{0,120}\b\d{3}\+? cities[^.<>]{0,160}", r"[^.<>]{0,80}\b1[0-9]{2}\+? countries[^.<>]{0,100}"], "Cloudflare network footprint"),
    ("aws-high-memory", "https://aws.amazon.com/ec2/instance-types/high-memory/",
     [r"[^.]{0,160}\b(24|32) TiB[^.]{0,200}\.", r"[^.]{0,120}SAP HANA[^.]{0,160}\."], "EC2 High Memory instances (not RDS)"),
    ("hadoop-mapreduce", "https://hadoop.apache.org/docs/stable/hadoop-mapreduce-client/hadoop-mapreduce-client-core/MapReduceTutorial.html",
     [r"Hadoop MapReduce is a software framework[^.]{0,400}\.", r"[^.]{0,120}batch[^.]{0,160}\."], "MapReduce is batch"),
    ("brewer-cap-12", "https://www.infoq.com/articles/cap-twelve-years-later-how-the-rules-have-changed/",
     [r"[^.]{0,200}\bATM[^.]{0,260}\.", r"[^.]{0,160}2 of 3[^.]{0,260}\."], "Brewer: CAP twelve years later"),
    ("messenger-myrocks", "https://engineering.fb.com/2018/06/26/core-infra/migrating-messenger-storage-to-optimize-performance/",
     [r"[^.]{0,200}MyRocks[^.]{0,220}\.", r"[^.]{0,160}HBase[^.]{0,220}\."], "Messenger HBase -> MyRocks"),
    ("slack-vitess", "https://slack.engineering/scaling-datastores-at-slack-with-vitess/",
     [r"[^.]{0,200}Vitess[^.]{0,220}\.", r"[^.]{0,160}MySQL[^.]{0,200}\."], "Slack on Vitess/MySQL"),
    ("flickr-ticket", "https://code.flickr.net/2010/02/08/ticket-servers-distributed-unique-primary-keys-on-the-cheap/",
     [r"[^.]{0,200}auto-increment-(increment|offset)[^.]{0,220}", r"[^.]{0,200}(SPOF|single point of failure|two ticket servers)[^.]{0,220}\."], "Flickr ticket servers"),
    ("snowflake-readme", "https://raw.githubusercontent.com/twitter-archive/snowflake/snowflake-2010/README.mkd",
     [r"[^\n]{0,200}(non-monotonic|run backwards|refuse to generate)[^\n]{0,240}", r"[^\n]{0,120}k-sorted[^\n]{0,200}", r"[^\n]{0,80}(datacenter|worker) (id|number)[^\n]{0,160}"], "Snowflake clock + layout"),
    ("stripe-rate-limiters", "https://stripe.com/blog/rate-limiters",
     [r"[^.]{0,200}token bucket[^.]{0,220}\.", r"[^.]{0,160}load shedder[^.]{0,200}\."], "Stripe uses token bucket"),
    ("aws-apigw-throttle", "https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html",
     [r"[^.]{0,200}token bucket[^.]{0,260}\."], "API Gateway uses token bucket"),
    ("shopify-leaky", "https://shopify.dev/docs/api/usage/limits",
     [r"[^.]{0,200}leaky bucket[^.]{0,260}\."], "Shopify uses leaky bucket"),
    ("s3-durability", "https://docs.aws.amazon.com/AmazonS3/latest/userguide/DataDurability.html",
     [r"[^.]{0,200}99\.999999999[^.]{0,260}\.", r"[^.]{0,200}(minimum of three|three Availability Zones|multiple Availability Zones)[^.]{0,220}\."], "S3 durability"),
    ("maglev", "https://research.google/pubs/maglev-a-fast-and-reliable-software-network-load-balancer/",
     [r"[^.]{0,200}consistent hashing[^.]{0,260}\."], "Maglev consistent hashing"),
    ("dynamodb-transactions", "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transactions.html",
     [r"[^.]{0,200}\bACID\b[^.]{0,260}\."], "DynamoDB ACID transactions"),
    ("mongodb-transactions", "https://www.mongodb.com/docs/manual/core/transactions/",
     [r"[^.]{0,200}multi-document transactions[^.]{0,260}\.", r"[^.]{0,120}\b4\.0\b[^.]{0,200}\."], "MongoDB multi-document ACID"),
    ("google-drive-resumable", "https://developers.google.com/workspace/drive/api/guides/manage-uploads",
     [r"[^.]{0,160}uploadType=resumable[^.]{0,220}\.", r"[^.]{0,160}(5 MB or less|simple upload)[^.]{0,220}\."], "Drive upload types"),
    ("azure-cache-aside", "https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside",
     [r"[^.]{0,200}read-through[^.]{0,280}\.", r"Load data on demand into a cache from a data store[^.]{0,200}\."], "Cache-aside vs read-through (Azure)"),
    ("aws-caching-strategies", "https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html",
     [r"[^.]{0,200}[Ll]azy loading[^.]{0,260}\.", r"[^.]{0,200}[Ww]rite-through[^.]{0,220}\."], "ElastiCache: lazy loading / write-through"),
    ("cassandra-bloom", "https://cassandra.apache.org/doc/latest/cassandra/managing/operating/bloom_filters.html",
     [r"[^.]{0,220}[Bb]loom filter[^.]{0,280}\.", r"[^.]{0,200}(off-heap|memory)[^.]{0,220}\."], "Cassandra bloom filters"),
    ("mysql-terminology", "https://dev.mysql.com/doc/refman/8.4/en/replication.html",
     [r"[^.]{0,200}(source|replica)s?\b[^.]{0,260}\."], "MySQL source/replica terminology"),
    ("vonage-nexmo", "https://developer.vonage.com/en/messaging/sms/overview",
     [r"[^.]{0,200}(Nexmo|Vonage SMS API)[^.]{0,220}\."], "Nexmo is now Vonage"),
    ("whatwg-sse", "https://html.spec.whatwg.org/multipage/server-sent-events.html",
     [r"[^.]{0,200}EventSource[^.]{0,220}\."], "Server-sent events in HTML standard"),
    ("apns-token-auth", "https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns",
     [r"[^.]{0,200}(JSON Web Token|provider token|\.p8)[^.]{0,260}\."], "APNs token-based auth"),
    ("messenger-e2ee", "https://about.fb.com/news/2023/12/default-end-to-end-encryption-on-messenger/",
     [r"[^.]{0,200}end-to-end encrypt[^.]{0,260}\."], "Messenger default E2EE"),
    ("youtube-av1", "https://blog.youtube/inside-youtube/new-era-video-infrastructure/",
     [r"[^.]{0,200}\bAV1\b[^.]{0,260}\."], "YouTube AV1 / Argos"),
    ("tinyurl-redirect-headers", "HEAD:https://tinyurl.com/qtj5opu", [r"(?im)^(HTTP/[^\n]*|location:[^\n]*|cache-control:[^\n]*)"], "Live redirect headers from the book's example link"),
]


def fetch(url):
    if url.startswith("HEAD:"):
        p = subprocess.run(["curl", "-sS", "-I", "-m", "25", "-A", UA, url[5:]], capture_output=True, text=True)
        return p.stdout or p.stderr
    p = subprocess.run(["curl", "-sS", "-L", "-m", "35", "--compressed", "-A", UA, "-w", "\n__HTTP__%{http_code}", url], capture_output=True)
    return p.stdout.decode("utf-8", "replace") or p.stderr.decode("utf-8", "replace")


def clean(txt):
    txt = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", txt)
    txt = re.sub(r"(?s)<[^>]+>", " ", txt)
    txt = html.unescape(txt)
    return re.sub(r"[ \t\r\f\v]+", " ", txt)


def run(t):
    tid, url, regs, note = t
    raw = fetch(url)
    code = (re.search(r"__HTTP__(\d+)", raw) or [None, "-"])[1] if not url.startswith("HEAD:") else "HEAD"
    txt = raw if url.startswith("HEAD:") or url.endswith("action=raw") or url.endswith(".mkd") else clean(raw)
    out = ["## %s  [%s]  (%s)\n   %s" % (tid, code, note, url)]
    for rg in regs:
        seen = 0
        for m in re.finditer(rg, txt):
            s = re.sub(r"\s+", " ", m.group(0)).strip()
            if len(s) < 12:
                continue
            out.append("   · " + s[:420])
            seen += 1
            if seen >= 2:
                break
        if not seen:
            out.append("   (no match for /%s/)" % rg[:50])
    return "\n".join(out)


def main():
    want = sys.argv[1:]
    targets = [t for t in TARGETS if not want or any(w in t[0] for w in want)]
    with cf.ThreadPoolExecutor(max_workers=10) as ex:
        res = list(ex.map(run, targets))
    text = "\n\n".join(res)
    print(text)
    with open(os.path.join(HERE, "verify_out.txt"), "a", encoding="utf-8") as f:
        f.write(text + "\n\n")


if __name__ == "__main__":
    main()
