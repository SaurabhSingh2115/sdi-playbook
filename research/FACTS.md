# FACTS.md: verified facts, must-fix errata and what-if forks per chapter

Compiled by the lead author before chapters were drafted. "✓ verified" = checked this session against the
source named. "candidate" = looks wrong/outdated, **verify yourself before writing an errata note** (and
drop it if it does not hold up). Before citing any URL, make sure it resolves
(`curl -sIL -m 20 <url> | grep -i '^HTTP'`; some sites answer 403 to curl but work in browsers: RFC
Editor, docs sites and well-known engineering blogs are fine to cite).

Book text: `book/chNN.txt`. Page images: `book/pages/p-NNN.png` (96 dpi). PDF page ranges:

| ch | pages | figures / tables in the book | scoping dialogue |
| --- | --- | --- | --- |
| 01 | 5–33 | Figures 1-1 … 1-23 | none |
| 02 | 34–41 | Figure 2-1, Tables 2-1 … 2-3 | none |
| 03 | 42–50 | Figures 3-1 … 3-4 | example dialogue (news feed) |
| 05 | 71–86 | Figures 5-1 … 5-15, Tables 5-1, 5-2 | none |
| 06 | 87–109 | Figures 6-1 … 6-21 | none (requirements list) |
| 07 | 110–118 | Figures 7-1 … 7-7 | yes (5 questions) |
| 08 | 119–131 | Figures 8-1 … 8-8, Tables 8-1 … 8-4 | yes |
| 09 | 132–150 | Figures 9-1 … 9-10 | yes |
| 10 | 151–165 | Figures 10-1 … 10-14 | yes |
| 11 | 166–177 | Figures 11-1 … 11-8 | yes |
| 12 | 178–199 | Figures 12-1 … 12-19 | yes |
| 13 | 200–219 | Figures 13-1 … 13-15, Tables 13-1 … 13-4 | yes |
| 14 | 220–243 | Figures 14-1 … 14-28 | yes |
| 15 | 244–263 | Figures 15-1 … 15-15 | yes |
| 16 | 264–269 | no figures; link lists + Afterword (p. 269) | none |

Some figure images are missing from this PDF (e.g. Figure 4-6): if a page shows a caption but no image,
reconstruct the figure from the surrounding text and say so in the caption ("reconstructed").

## Cross-cutting verified facts (✓)

HTTP and web
- 429 Too Many Requests is defined in RFC 6585 §4 and "MAY include a Retry-After header". `Retry-After`
  = HTTP-date or delay-seconds (RFC 9110 §10.2.3). https://www.rfc-editor.org/rfc/rfc6585.html ·
  https://www.rfc-editor.org/rfc/rfc9110.html
- RFC 9110 (June 2022): 301 Moved Permanently and 308 are *heuristically cacheable* by default; 302 Found
  is not cacheable unless the response says so. Whether a browser re-asks is governed by `Cache-Control`
  / `Expires` on the redirect, not by the status code alone.
- There is no HTTP "Time-to-Live (TTL)" header. Freshness is set with `Cache-Control: max-age` /
  `s-maxage` (for shared caches such as CDNs) or `Expires` (RFC 9111). https://www.rfc-editor.org/rfc/rfc9111.html
- HTTP/1.1 defaults to persistent connections; `Connection: keep-alive` is an HTTP/1.0-era convention
  (RFC 9112 §9.3). https://www.rfc-editor.org/rfc/rfc9112.html#name-persistence
- WebSocket (RFC 6455, Dec 2011) starts as an HTTP Upgrade and uses ports 80 (ws) / 443 (wss).
  https://www.rfc-editor.org/rfc/rfc6455.html
- TLS: SSL 2.0 prohibited by RFC 6176 (2011), SSL 3.0 by RFC 7568 (June 2015); TLS 1.0/1.1 deprecated by
  RFC 8996 (March 2021); TLS 1.3 is RFC 8446 (Aug 2018). "SSL" today means TLS 1.2/1.3.
  https://www.rfc-editor.org/rfc/rfc8996.html · https://www.rfc-editor.org/rfc/rfc8446.html
- Bearer tokens in URLs: RFC 6750 §2.3 says SHOULD NOT; RFC 9700 (OAuth 2.0 Security BCP, Jan 2025) says
  clients MUST NOT pass access tokens in a URI query parameter (they leak via logs, history, Referer).
  Use the `Authorization: Bearer …` header. https://www.rfc-editor.org/rfc/rfc9700.html
- robots.txt is standardised as RFC 9309 (Sept 2022); crawlers SHOULD NOT use a cached copy for more
  than 24 hours. https://www.rfc-editor.org/rfc/rfc9309.html
- Google Search docs: "Dynamic rendering is a workaround and not a recommended solution"; it means
  serving pre-rendered HTML to crawlers only, which is not the same thing as server-side rendering.
  https://developers.google.com/search/docs/crawling-indexing/javascript/dynamic-rendering

Caching
- The flow "app checks cache → on miss app reads DB → app writes cache" is **cache-aside (lazy loading)**.
  In true **read-through**, the cache itself (library/provider) loads from the DB on a miss.
  https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside ·
  https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html

Distributed data
- Dynamo paper (SOSP 2007): "R + W > N yields a quorum-like system"; latency "is dictated by the slowest
  of the R (or W) replicas"; sloppy quorum uses the first N *healthy* nodes of the preference list;
  common (N, R, W) = (3, 2, 2); vector-clock truncation threshold "(say 10)".
  https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf
- Quorum overlap (W + R > N) is **not** linearizability in Dynamo-style stores: sloppy quorums + hinted
  handoff, concurrent writes resolved by last-write-wins with skewed clocks, partially failed writes and
  read-repair races can all surface stale/contradictory values (Kleppmann, DDIA ch. 5 and 9; Jepsen
  analyses). Cassandra needs lightweight transactions (Paxos) for linearizable operations.
  https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html
- CAP: C means linearizability; P is not optional in a real network, so the real choice is C vs A
  *during a partition* (Brewer, "CAP Twelve Years Later", 2012; Kleppmann, "Please stop calling
  databases CP or AP"). https://www.infoq.com/articles/cap-twelve-years-later-how-the-rules-have-changed/
  (returns 405 to curl, fine in browsers) · https://martin.kleppmann.com/2015/05/11/please-stop-calling-databases-cp-or-ap.html
- Cassandra keeps Bloom filters **in memory** (off-heap), persisted next to each SSTable so they can be
  reloaded. Read path: memtable → (row cache) → Bloom filter → key cache/partition summary/index →
  compression offsets → SSTable data; results from memtable and several SSTables are merged.
  https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html
- DynamoDB supports ACID transactions (`TransactWriteItems`); MongoDB has multi-document ACID
  transactions since 4.0. "NoSQL = no ACID" is outdated.
  https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transactions.html ·
  https://www.mongodb.com/docs/manual/core/transactions/
- Amazon S3: designed for 99.999999999% (11 nines) durability, data stored across at least 3
  Availability Zones (for most storage classes). https://docs.aws.amazon.com/AmazonS3/latest/userguide/DataDurability.html

IDs
- RFC 9562 (May 2024) obsoletes RFC 4122 and adds UUIDv6/v7; **UUIDv7** starts with a 48-bit Unix
  millisecond timestamp, so values are time-ordered. https://www.rfc-editor.org/rfc/rfc9562.html
- UUIDv4 collision odds: generating 1 billion per second for about **86 years** gives a 50% chance of one
  collision (Wikipedia, "Universally unique identifier" → Collisions; 2.71 quintillion UUIDs).
- Twitter Snowflake: custom epoch 1288834974657 = 2010-11-04 01:42:54.657 UTC ✓; 41 timestamp bits last
  2^41 ms ≈ 69.7 years ✓; 12 sequence bits = 4096 IDs per ms per machine; the original implementation
  refuses to generate IDs when the clock moves backwards and relies on NTP.
  https://github.com/twitter-archive/snowflake/tree/snowflake-2010
- Flickr ticket servers: two MySQL servers with `auto-increment-increment = 2` and offsets 1 and 2
  (odd/even), round-robin between them.
  https://code.flickr.net/2010/02/08/ticket-servers-distributed-unique-primary-keys-on-the-cheap/

Numbers
- Jeff Dean's latency numbers as printed in the book's Table 2-2 match his 2009 LADIS keynote slide
  exactly (mutex lock/unlock 100 ns, compress 1K with Zippy 10,000 ns, disk seek 10 ms, read 1 MB
  sequentially from disk 30 ms…). That is **not** an error; just note they are 2009–2010 hardware and
  the book itself points to the 2020 visualisation.
- Base 62 (0–9, a–z, A–Z): 11157 → `2TX` ✓; 2009215674938 → `zn9edcu` ✓; 62^7 = 3,521,614,606,208
  (≈ 3.5 trillion); a 64-bit Snowflake-size ID encodes to 11 characters, not 7.
- For `https://en.wikipedia.org/wiki/Systems_design`: CRC32 = 5cb54054, MD5 =
  5a62509a84df9ee03fe1230b9df8b84e, SHA-1 = 0eeae7916c06853901d9ccbefbfcaf4de57ed85b ✓ (computed).

Who uses what (2024–2026 state)
- Rate limiting: Stripe and Amazon API Gateway document token buckets; Shopify documents a leaky bucket
  (meter style: reject when full); NGINX `limit_req` is a leaky bucket.
- Discord moved messages from Cassandra to ScyllaDB (2022–23): https://discord.com/blog/how-discord-stores-trillions-of-messages
- Facebook Messenger moved from HBase to MyRocks (2018):
  https://engineering.fb.com/2018/06/26/core-infra/migrating-messenger-storage-to-optimize-performance/
  and Messenger turned on default end-to-end encryption in Dec 2023.
- Slack stores messages in MySQL sharded with Vitess: https://slack.engineering/scaling-datastores-at-slack-with-vitess/
- Hadoop MapReduce is a **batch** framework (Apache docs); stream processors are Kafka Streams, Flink,
  Spark Structured Streaming, Storm, Samza.
- YouTube serves AV1 alongside VP9 and H.264; HLS and MPEG-DASH are the dominant streaming protocols;
  Microsoft Smooth Streaming and Adobe HDS are legacy.
- Cloudflare's network: 194 cities in May 2020 (the book calls them "edge servers"); 330+ cities now.
  https://www.cloudflare.com/network/
- goo.gl: Google announced shutdown for 25 Aug 2025, then said actively used links keep working.
  All goo.gl / bit.ly links in Chapter 16 still redirected when checked (see `research/links.json`).
- TinyURL today answers the book's sample short link with **302** and
  `cache-control: max-age=0, must-revalidate, no-cache, no-store, private` (checked Dec 2026).
- AWS: the "24 TB of RAM" machine the book mentions is an EC2 High Memory instance (`u-24tb1`), not an
  RDS database instance class (the book cites the EC2 High Memory page but calls it RDS).

## Per-chapter briefs

### ch01 Scale from zero to millions of users (pp. 5–33) · nav "Scale 0 → millions"
- Must-fix: the caching strategy shown in Figure 1-7 and called "read-through cache" is **cache-aside
  (lazy loading)**. Teach cache-aside, then explain real read-through/write-through/write-behind.
- Candidates: "optional HTTP header Time-to-Live (TTL)" for CDN (no such header); "message queue is a
  durable component, stored in memory" (contradiction: durable queues persist to disk/replicate);
  "master generally only supports write operations" (the primary serves reads too; replicas are
  read-only); "RDS … 24 TB of RAM" (EC2 High Memory, see above); "horizontal scaling, also known as
  sharding" (sharding is one form of horizontal scaling for databases); replication ≠ backup and async
  replication can lose the last writes on failover; master/slave → primary/replica; sticky sessions
  "ELB" example fine; the Stack Overflow 2013 single-master stat is historical.
- No dialogue. What-if forks = the chapter's either/or decisions: SQL vs NoSQL; vertical vs horizontal
  scaling; sticky sessions vs stateless web tier; cache-aside vs read-through/write-through;
  active-passive vs multi-primary replication; geoDNS multi-DC vs single region; sharding by user_id vs
  other keys / when not to shard.
- Cover every step of the evolution (single server → DB split → LB → replication → cache → CDN →
  stateless tier → multi-DC → message queue → logging/metrics/automation → sharding) and the final
  "millions of users and beyond" summary list.

### ch02 Back-of-the-envelope estimation (pp. 34–41) · nav "Estimation"
- Candidates: Twitter example says media "tweet_id 64 bytes" (a 64-**bit** ID is 8 bytes; check the
  exact wording on the page), "Peek QPS" typo; SLA table (verify downtime numbers: 99% = 14.40 min/day,
  3.65 days/year; 99.9% = 1.44 min/day, 8.77 h/year; 99.99% = 8.64 s/day, 52.60 min/year; 99.999% =
  864 ms/day, 5.26 min/year; 99.9999% = 86.4 ms/day, 31.56 s/year); power-of-two table (1 KB = 2^10
  bytes; note KiB vs KB).
- Latency table matches Dean's 2009 slide (not an error; add a "what changed since" note: SSDs/NVMe
  make random reads ~100 µs or less, so "avoid disk seeks" matters less; network numbers still hold).
- Recompute the whole Twitter QPS/storage estimate: 300 M MAU × 50% = 150 M DAU; 2 tweets/day → 3,472
  QPS ≈ 3,500; peak 2× ≈ 7,000; media: 150 M × 2 × 10% × 1 MB = 30 TB/day; 5 years ≈ 55 PB.
- No dialogue. What-if forks = change one assumption and redo the estimate (10% vs 50% DAU, 10× read
  ratio, video instead of images, 1-year vs 5-year retention, peak factor), plus "what if the interviewer
  wants precision" and "what if they give you different units".
- Use several `<calc>` blocks (QPS, storage, availability/downtime) and ≥ 4 drills. This chapter is the
  estimation gym's foundation.

### ch03 A framework for system design interviews (pp. 42–50) · nav "Interview framework"
- Candidates: "ask for hints" appears under Don'ts in some printings (check the Dos/Don'ts lists on the
  page; asking for hints when stuck is a Do); "weariness" typo; EdgeRank as the feed-ranking example is
  long retired; the feed API examples pass `auth_token` in the URL (see RFC 9700 above).
- Cover the 4 steps with their time budget (3–10 / 10–15 / 10–25 / 3–5 minutes for a 45-minute
  session), the red flags (over-engineering, narrow-mindedness, stubbornness), the example questions,
  the news-feed walkthrough (Figures 3-1 … 3-4), Dos and Don'ts.
- What-if: replay the news-feed example answers the other way (web only vs mobile+web; ranked vs
  reverse-chron; 5,000 friends vs millions of followers; text-only vs media; 10 M DAU vs 1 B), and
  process forks (the interviewer stays silent; wants depth on one component; 30-minute slot).

### ch05 Design consistent hashing (pp. 71–86) · nav "Consistent hashing"
- Tables 5-1/5-2 (hash % 4 vs % 3) were recomputed and are correct.
- Candidates: virtual nodes also called "replicas" (confusing: not data replicas); "consistent hashing
  … mitigates the hotspot key problem" (it spreads *keys* evenly; one celebrity key is still on one
  node); typo "collecting both ends"; the SHA-1 hash space is 0 … 2^160 − 1; std-dev figures (5% at
  200 vnodes, 10% at 100) come from the cited Tom White blog: keep, attribute.
- Real-world list: Dynamo, Cassandra, Discord, Akamai, Maglev. Note Maglev uses its own lookup-table
  hashing (not a ring) and Cassandra uses tokens/vnodes.
- What-if forks: plain mod-N (when is it fine?), rendezvous (HRW) hashing, jump consistent hash,
  consistent hashing with bounded loads, heterogeneous server capacities (weighted vnodes).
- Widget: `hash-ring`. Use `ring` diagrams for Figures 5-3 … 5-15.

### ch06 Design a key-value store (pp. 87–109) · nav "Key-value store"
- Must-fix: (1) "W + R > N … strong consistency is guaranteed": quorum overlap ≠ linearizability (see
  above); (2) Figure 6-19/6-21 draw the Bloom filter on disk: it lives in memory.
- Candidates: CAP "pick two of three" framing and definitions; "CP … must block all write operations
  to n1 and n2" (the majority side can keep serving); bank example (real ATMs favour availability with
  limits and reconcile later, per Brewer); "vector locks" typo; conflict rule should be "neither clock
  dominates"; vector clocks *detect* conflicts, the client/merge logic resolves; "coordinator waits for
  the slowest replica" (it waits for the W-th / R-th fastest); "strong consistency … until every replica
  has agreed" (a majority suffices); "Dynamo"/"DynamoDB" conflation; "distributed hash table" used as a
  synonym for KV store; write/read path omits compaction and tombstones; gossip/heartbeat details fine;
  Merkle tree section: check bucket numbers.
- What-if forks: CP instead of AP (leader-based replication with Raft/Paxos, e.g. etcd, ZooKeeper,
  Spanner-style); last-write-wins or CRDTs instead of vector clocks; large values (> 10 KB → blob store
  + pointer); range scans needed (order-preserving partitioning, not hashing); single data center;
  strict durability on every write.
- Widgets: `quorum`, `vector-clock`, `bloom`. Recreate Figure 6-9 (vector clock history D1–D5), the
  Merkle tree figures, write path and read path.

### ch07 Design a unique ID generator (pp. 110–118) · nav "Unique ID generator"
- Candidates: UUID "IDs do not go up with time" → true for v4, outdated by UUIDv7 (RFC 9562);
  "1 billion UUIDs per second for approximately 100 years" → about 86 years (Wikipedia); typos
  "collusion", "Flicker"; the wrap-up clock-synchronisation note is muddled ("multiple cores"): the real
  hazard is the wall clock stepping backwards / differing between machines (NTP, leap seconds);
  multi-master auto-increment by k: explain why it breaks when servers are added.
- Verified: Snowflake layout 1 + 41 + 5 + 5 + 12 bits; epoch and ~69.7 years; 4096 IDs/ms/machine;
  worked example in the book 297616116568 + 1288834974657 = 1586451091225 → 2020-04-09 16:51:31 UTC.
- What-if forks (dialogue): IDs need not be numeric; IDs must increment by exactly 1 (strictly
  sequential) vs just time-ordered; 128 bits allowed; not ordered by date at all; small scale (< 10k
  IDs/s on one DB); IDs must not leak creation time or volume (unguessable public IDs).
- Widget: `snowflake`. `bits` diagram for Figure 7-5.

### ch08 Design a URL shortener (pp. 119–131) · nav "URL shortener"
- Must-fix: storage estimate. 100 M URLs/day × 365 × 10 years = 365 billion records; × 100 bytes =
  **36.5 TB**, not 365 TB (the book's "365 billion * 100 bytes * 10 years = 365 TB" multiplies by 10
  years twice).
- Candidates: 301 vs 302: "301 … the browser caches the response" is a simplification (RFC 9110 +
  Cache-Control; TinyURL now sends 302 with no-store, see above); base-62 section: a Snowflake-style
  64-bit unique ID gives an 11-character code, 7 characters only hold IDs below 62^7 ≈ 3.5 trillion (so
  the ID generator must be a compact counter-style one for 7 chars); Table 8-2 hash values (compare
  with the verified values above); the POST API returns the short URL: fine; `hashValue` length
  reasoning 62^7 ≈ 3.5 trillion ≥ 365 billion ✓; Bloom filter mention for collision checks fine.
- What-if forks (dialogue): custom aliases allowed; links can be deleted/updated/expire; analytics is a
  first-class requirement (302 + click stream); shorter than 7 or pronounceable codes; private/secret
  links (unguessable, so no sequential IDs); 100× scale; non-ASCII/longer character sets.
- Widget: `base62`; `<calc>` for QPS/storage. Recreate Tables 8-1 … 8-4 (8-3 compares hash+collision
  resolution vs base-62 conversion).

### ch09 Design a web crawler (pp. 132–150) · nav "Web crawler"
- Candidates: "server-side rendering (also called dynamic rendering)" conflates two things (see
  above); robots.txt is now RFC 9309; DNS resolver "threads blocked" detail is specific to the Mercator
  paper's Java era; content-seen via hash only catches exact duplicates (near-duplicates need
  simhash/minhash, Google's 2007 paper); references [8] and [11] duplicate; storage estimate: 1 billion
  pages/month → ~400 pages/s (peak 800), 500 KB/page → 500 TB/month, 5 years → 30 PB ✓ (recompute).
- What-if forks (dialogue): purpose = data mining or archiving instead of search indexing (freshness
  vs completeness); HTML only → images/PDF/video too; no need to store pages for 5 years; ignore
  duplicates or not; newly added/edited pages must be picked up within minutes (freshness-first:
  sitemaps, change feeds, priority recrawl); JavaScript-heavy sites (rendering farm).
- Recreate the URL frontier figures (front queues/prioritizer, back queues/politeness), BFS vs DFS, the
  component walkthrough (Figure 9-4 has 11 numbered steps).

### ch10 Design a notification system (pp. 151–165) · nav "Notification system"
- Must-fix: the email-sending API example uses the path `/v1/sms/send` (it is an email request body;
  should be an email/notification endpoint).
- Candidates: typo "RadditMQ"; `phone_number` stored as integer in the schema figure (should be a
  string: leading zeros, `+`, length); "appKey/appSecret" for push is vendor-specific and dated (APNs
  uses provider tokens/JWT or certificates over HTTP/2; FCM HTTP v1 uses OAuth 2.0 service-account
  tokens; the legacy FCM APIs were shut down in 2024: verify); Nexmo is now Vonage; "exactly-once" is
  not achievable, hence dedupe by event ID; iOS payload example; 10 M push, 1 M SMS, 5 M email per day.
- What-if forks (dialogue): hard real-time delivery guarantees instead of "soft real-time"; no opt-out
  (regulatory/transactional alerts); web push or in-app inbox added; notifications triggered only by
  server schedules vs client apps; 100× volume; strict ordering; a single channel only (SMS OTP).
- Recreate all figures (10-1 … 10-14): per-channel flows (APNs, FCM, SMS, email), contact-info
  gathering, high-level design (before/after queues), retry, templates, rate limiting, monitoring,
  event tracking, final design.

### ch11 Design a news feed system (pp. 166–177) · nav "News feed"
- Candidates: feed APIs carry `auth_token` in the URL/form (use the Authorization header); "consistent
  hashing … helps mitigate the hotkey problem" (same caveat as ch05); typo "Lose couple"; "graph
  databases are suitable for friend relationships" (Facebook's TAO is a graph *API* over MySQL +
  cache); 5-layer cache figure names; fanout terminology (push = fanout on write, pull = on read).
- What-if forks (dialogue): ML-ranked feed instead of reverse chronological (candidate generation,
  feature store, ranking service, feed is computed more at read time); follower model with celebrities
  (millions of followers → hybrid fanout); text only vs images/video; web only; 100 M+ DAU; friends
  limit removed; near-real-time freshness for some authors.
- `<calc>` for fanout cost (posts/s × average friends). Recreate Figures 11-1 … 11-8 (feed publishing,
  newsfeed building, fanout service detail, retrieval detail, cache tiers).

### ch12 Design a chat system (pp. 178–199) · nav "Chat system"
- Must-fix: schema typo `bitint` → `bigint` (message tables).
- Candidates: "a user can be logged in to multiple accounts at the same time" (means multiple
  *devices*); "keep-alive header" claim (persistent connections are the HTTP/1.1 default); storage
  examples outdated (Facebook Messenger HBase → MyRocks; Discord Cassandra → ScyllaDB); "relational
  databases do not handle long tail of data well" is overgeneralised (Slack/Vitess, MyRocks);
  HBase/Cassandra called key-value stores (they are wide-column); Server-Sent Events not mentioned as
  an option; `message_id` generation choices; "ZooKeeper for service discovery" fine; heartbeat numbers
  (5 s interval, 30 s timeout: check the page); 50 M DAU; group size 100; text ≤ 100,000 chars; no E2EE
  required in the book's scope; multi-device sync via `cur_max_message_id`.
- What-if forks (dialogue): very large groups/channels (100k members: fan-out on read, per-channel
  timeline, no per-recipient queues); media attachments; end-to-end encryption required (Signal
  protocol, server can't index/search, multi-device key management); message history not kept forever;
  web only / single device; 1-on-1 only; delivery receipts and typing indicators.
- `seq` diagrams for polling / long polling / WebSocket (Figures 12-3 … 12-5); recreate the 1-on-1
  flow, sync queues, small-group flow, presence (login, logout, disconnect, fanout) figures; `<calc>`
  for connection memory (1 M concurrent × 10 KB = 10 GB).

### ch13 Design a search autocomplete system (pp. 200–219) · nav "Search autocomplete"
- Must-fix: (1) the text walks an example with prefix "tr" while Figure 13-7/13-8 highlight a
  different prefix ("be"): make text and figure agree; (2) Hadoop MapReduce is listed among **stream**
  processing systems: it is batch.
- Candidates: complexity notation (`p` prefix length, `n` nodes, `c` "children of a node": the
  algorithm visits all descendants under the prefix node, not just children); SQL example uses
  backticks/odd quoting for the LIKE string; typo "twillo"; frequency numbers inconsistent between
  figures (e.g. "win": 50 in one, 11 in another: check pages); reference [4] mismatch; 24,000 QPS
  estimate: 10 M DAU × 10 searches × 20 bytes(chars)/query ÷ 86,400 ≈ 24,000, peak 48,000; storage
  20% new × … = 0.4 GB/day (recompute); browser caching example (Google used `max-age=3600`, private).
- What-if forks (dialogue): matching in the middle of the query (infix) or fuzzy/typo-tolerant
  matching (n-gram or FST indexes, edit-distance automata); spell-check/autocorrect wanted; ranking by
  personalisation or ML rather than historical popularity; multi-language (Unicode tries, per-country
  tries); real-time trending queries (streaming pipeline, time-decayed weights); capitalisation and
  special characters; < 5 suggestions or more.
- Widget: `trie`; `tree` diagrams for the trie figures; recreate Tables 13-1 … 13-4 and the data
  gathering pipeline (analytics logs → aggregators → aggregated data → workers → trie DB → trie cache).

### ch14 Design YouTube (pp. 220–243) · nav "YouTube"
- Must-fix: live-streaming wrap-up point says live streaming has a "higher latency requirement": it
  needs **lower** latency (stricter).
- Candidates: "(MPEG, HLS, etc)" style lists conflate codecs (H.264, VP9, AV1), containers (MP4, WebM,
  FLV) and streaming protocols (HLS, MPEG-DASH); Microsoft Smooth Streaming / Adobe HDS are legacy;
  the DAG text and its figure disagree on the number of stages (check pages); "transcoding … also
  called encoding" (transcoding = decode + re-encode); GOP alignment; pre-signed URL upload; CDN cost
  estimate: 5 M DAU × 5 videos × 0.3 GB × $0.02/GB = $150,000/day ✓ (recompute; note CDN list prices
  have fallen and big players peer/own CDNs); storage 5 M × 10% × 300 MB = 150 TB/day; error handling
  list (recoverable vs non-recoverable); DRM/AES/watermark safety options.
- What-if forks (dialogue): live streaming instead of upload-then-watch; no 1 GB cap (multi-GB/4K/8K
  files); build your own CDN/storage instead of cloud services; only one client type or resolution;
  encryption/DRM mandatory; short-form vertical video (different caching/recommendation profile);
  international users first.
- Recreate: high-level design, upload flow (two parallel processes), streaming flow, transcoding DAG,
  transcoding architecture (preprocessor, DAG scheduler, resource manager, task workers, temporary
  storage), the optimisation figures (parallel upload by GOP, upload centres, message queues between
  stages), pre-signed URL flow, CDN long-tail strategy.

### ch15 Design Google Drive (pp. 244–263) · nav "Google Drive"
- Must-fix: "SSL" for data in transit → TLS (see above).
- Candidates: "block-level storage"/"block storage" terminology mixes cloud block devices with what is
  really file *chunking* on top of object storage (S3 is object storage); delta sync with fixed 4 MB
  blocks breaks when bytes are inserted near the start (content-defined chunking, rsync-style rolling
  hash); schema figure vs text mismatches (`workspace` vs `namespace`, `lastest_version` typo, where
  block hashes live: check Figure 15-13); "NoSQL databases do not support ACID by default" and "strong
  consistency is easy with relational DBs" are overgeneralised; "client-side encryption is not ideal"
  style remarks (if present; E2EE trades away server-side dedup/preview/search); 10 M DAU × 2 uploads
  × 500 KB; 50 M users × 10 GB = 500 PB ✓ (recompute); upload QPS ≈ 240, peak 480; resumable upload
  API; S3 11 nines; long polling for the notification service (why not WebSocket: one-directional,
  infrequent); storage savings (dedup, version limits, cold storage).
- What-if forks (dialogue): real-time collaborative editing (Google Docs: operational transformation or
  CRDTs, per-document session servers; file sync's last-writer conflict handling is not enough); files
  need not be encrypted / must be end-to-end encrypted; small files only vs > 10 GB files; web only; no
  version history; direct client-to-cloud upload (pre-signed URLs) instead of through block servers;
  strong vs eventual consistency for metadata.
- Widget: `delta-sync`; `<calc>` for storage and QPS. Recreate the simple single-server setup, S3
  replication figure, high-level design, block servers (delta sync + compression + encryption), metadata
  DB schema, upload flow (two parallel requests), download flow, notification service, conflict
  resolution figure.

### ch16 The learning continues (pp. 264–269) · nav "Keep learning"
- This chapter is two link lists (real-world systems; company engineering blogs) plus the Afterword.
  Cover **every** entry: group them by theme, say in one line what each teaches and which playbook
  chapter it deepens. Use `research/links.json` (already resolved): show the resolved destination
  URLs (not the goo.gl/bit.ly short links) and flag dead/moved ones with the current location.
- Known link rot (✓ checked): Facebook notes (login wall), the Multifeed post on code.facebook.com
  (now under engineering.fb.com), LinkedIn "A brief history of scaling LinkedIn" (404), Instagram
  engineering (instagram-engineering.com), blog moves: Asana, Cloudera, Docker, Dropbox (dropbox.tech),
  eBay, Groupon, LinkedIn (linkedin.com/blog/engineering), PayPal (medium.com/paypal-tech: verify),
  Pinterest (medium.com/pinterest-engineering), Reddit, Shopify (shopify.engineering), Stripe
  (stripe.com/blog/engineering: verify), Twitter (blog.x.com/engineering), Bittorrent (down).
- Candidate errata: "The Google File System" entry mislabeled in the list (check the page: it appears
  next to a Google Docs title); goo.gl shutdown note.
- What-if section: "What if they ask a system that isn't in the book?" A pattern-transfer map: for
  ~10 common questions (ride sharing, ticket booking, payment system, distributed cache, typeahead for
  maps, metrics/monitoring, ad click aggregation, e-commerce flash sale, collaborative doc, file CDN)
  list which chapters' building blocks you'd reuse and what new problem appears.
- Quiz/cards here test synthesis across chapters (which building block for which symptom).
- Include the Afterword's message.
