#!/usr/bin/env python3
"""Resolve the Chapter 16 short links and health-check the engineering-blog URLs.
Writes links.json (list of dicts) next to this script."""
import concurrent.futures as cf
import json
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"

REAL_WORLD = [
    ("Facebook Timeline: Brought To You By The Power Of Denormalization", "https://goo.gl/FCNrbm"),
    ("Scale at Facebook", "https://goo.gl/NGTdCs"),
    ("Building Timeline: Scaling up to hold your life story", "https://goo.gl/8p5wDV"),
    ("Erlang at Facebook (Facebook chat)", "https://goo.gl/zSLHrj"),
    ("Facebook Chat", "https://goo.gl/qzSiWC"),
    ("Finding a needle in Haystack: Facebook's photo storage", "https://goo.gl/edj4FL"),
    ("Serving Facebook Multifeed: Efficiency, performance gains through redesign", "https://goo.gl/adFVMQ"),
    ("Scaling Memcache at Facebook", "https://goo.gl/rZiAhX"),
    ("TAO: Facebook's Distributed Data Store for the Social Graph", "https://goo.gl/Tk1DyH"),
    ("Amazon Architecture", "https://goo.gl/k4feoW"),
    ("Dynamo: Amazon's Highly Available Key-value Store", "https://goo.gl/C7zxDL"),
    ("A 360 Degree View Of The Entire Netflix Stack", "https://goo.gl/rYSDTz"),
    ("It's All A/Bout Testing: The Netflix Experimentation Platform", "https://goo.gl/agbA4K"),
    ("Netflix Recommendations: Beyond the 5 stars (Part 1)", "https://goo.gl/A4FkYi"),
    ("Netflix Recommendations: Beyond the 5 stars (Part 2)", "https://goo.gl/XNPMXm"),
    ("Google Architecture", "https://goo.gl/dvkDiY"),
    ("The Google File System (Google Docs)", "https://goo.gl/xj5n9R"),
    ("Differential Synchronization (Google Docs)", "https://goo.gl/9zqG7x"),
    ("YouTube Architecture", "https://goo.gl/mCPRUF"),
    ("Seattle Conference on Scalability: YouTube Scalability", "https://goo.gl/dH3zYq"),
    ("Bigtable: A Distributed Storage System for Structured Data", "https://goo.gl/6NaZca"),
    ("Instagram Architecture: 14 Million Users, Terabytes Of Photos, 100s Of Instances, Dozens Of Technologies", "https://goo.gl/s1VcW5"),
    ("The Architecture Twitter Uses To Deal With 150M Active Users", "https://goo.gl/EwvfRd"),
    ("Scaling Twitter: Making Twitter 10000 Percent Faster", "https://goo.gl/nYGC1k"),
    ("Announcing Snowflake", "https://goo.gl/GzVWYm"),
    ("Timelines at Scale", "https://goo.gl/8KbqTy"),
    ("How Uber Scales Their Real-Time Market Platform", "https://goo.gl/kGZuVy"),
    ("Scaling Pinterest", "https://goo.gl/KtmjW3"),
    ("Pinterest Architecture Update", "https://goo.gl/w6rRsf"),
    ("A Brief History of Scaling LinkedIn", "https://goo.gl/8A1Pi8"),
    ("Flickr Architecture", "https://goo.gl/dWtgYa"),
    ("How We've Scaled Dropbox", "https://goo.gl/NjBDtC"),
    ("The WhatsApp Architecture Facebook Bought For $19 Billion", "https://bit.ly/2AHJnFn"),
]

BLOGS = [
    ("Airbnb", "https://medium.com/airbnb-engineering"), ("Amazon", "https://developer.amazon.com/blogs"),
    ("Asana", "https://blog.asana.com/category/eng"), ("Atlassian", "https://developer.atlassian.com/blog"),
    ("Bittorrent", "http://engineering.bittorrent.com"), ("Cloudera", "https://blog.cloudera.com"),
    ("Docker", "https://blog.docker.com"), ("Dropbox", "https://blogs.dropbox.com/tech"),
    ("eBay", "http://www.ebaytechblog.com"), ("Facebook", "https://code.facebook.com/posts"),
    ("GitHub", "https://githubengineering.com"), ("Google", "https://developers.googleblog.com"),
    ("Groupon", "https://engineering.groupon.com"), ("Highscalability", "http://highscalability.com"),
    ("Instacart", "https://tech.instacart.com"), ("Instagram", "https://engineering.instagram.com"),
    ("Linkedin", "https://engineering.linkedin.com/blog"), ("Mixpanel", "https://mixpanel.com/blog"),
    ("Netflix", "https://medium.com/netflix-techblog"), ("Nextdoor", "https://engblog.nextdoor.com"),
    ("PayPal", "https://www.paypal-engineering.com"), ("Pinterest", "https://engineering.pinterest.com"),
    ("Quora", "https://engineering.quora.com"), ("Reddit", "https://redditblog.com"),
    ("Salesforce", "https://developer.salesforce.com/blogs/engineering"), ("Shopify", "https://engineering.shopify.com"),
    ("Slack", "https://slack.engineering"), ("Soundcloud", "https://developers.soundcloud.com/blog"),
    ("Spotify", "https://labs.spotify.com"), ("Stripe", "https://stripe.com/blog/engineering"),
    ("System design primer", "https://github.com/donnemartin/system-design-primer"),
    ("Twitter", "https://blog.twitter.com/engineering/en_us.html"), ("Thumbtack", "https://www.thumbtack.com/engineering"),
    ("Uber", "http://eng.uber.com"), ("Yahoo", "https://yahooeng.tumblr.com"),
    ("Yelp", "https://engineeringblog.yelp.com"), ("Zoom", "https://medium.com/zoom-developer-blog"),
]


def first_hop(url):
    p = subprocess.run(["curl", "-sS", "-o", "/dev/null", "-m", "20", "-A", UA, "-w", "%{http_code} %{redirect_url}", url],
                       capture_output=True, text=True)
    parts = (p.stdout or "").split(" ", 1)
    return (parts[0] if parts else ""), (parts[1].strip() if len(parts) > 1 else "")


def final(url):
    p = subprocess.run(["curl", "-sS", "-o", "/dev/null", "-L", "--max-redirs", "8", "-m", "30", "-A", UA,
                        "-w", "%{http_code} %{url_effective}", url], capture_output=True, text=True)
    parts = (p.stdout or "").split(" ", 1)
    err = (p.stderr or "").strip().splitlines()[-1][:120] if p.stderr.strip() else ""
    return (parts[0] if parts else ""), (parts[1].strip() if len(parts) > 1 else ""), err


def do(item):
    kind, title, url = item
    rec = {"kind": kind, "title": title, "book_url": url}
    if kind == "paper":
        code, target = first_hop(url)
        rec["short_status"] = code
        rec["target"] = target
        if target:
            fcode, furl, err = final(target)
            rec["final_status"], rec["final_url"], rec["err"] = fcode, furl, err
    else:
        fcode, furl, err = final(url)
        rec["final_status"], rec["final_url"], rec["err"] = fcode, furl, err
    return rec


def main():
    items = [("paper", t, u) for t, u in REAL_WORLD] + [("blog", t, u) for t, u in BLOGS]
    with cf.ThreadPoolExecutor(max_workers=12) as ex:
        out = list(ex.map(do, items))
    with open(os.path.join(HERE, "links.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1)
    for r in out:
        if r["kind"] == "paper":
            print("P | %s | short=%s -> %s | final=%s %s %s" % (r["title"][:46], r.get("short_status"), (r.get("target") or "")[:95], r.get("final_status", ""), (r.get("final_url") or "")[:80] if r.get("final_url") != r.get("target") else "(same)", r.get("err", "")))
        else:
            print("B | %s | %s -> %s %s %s" % (r["title"], r["book_url"], r.get("final_status"), (r.get("final_url") or "")[:80], r.get("err", "")))


if __name__ == "__main__":
    main()
