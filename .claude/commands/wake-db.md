---
description: Wake the Supabase database if it is hibernating
---
The Supabase project `goubymjacnemggyhmonu` is on the free plan and hibernates when idle. SQL calls then time out even though the dashboard says "healthy", and Supabase's health check reports "hibernated".

1. Check with Supabase MCP `get_issues` (type health). If it says hibernated, continue.
2. Send one REST request to wake it: get the publishable key with `get_publishable_keys`, then open `https://goubymjacnemggyhmonu.supabase.co/rest/v1/rpc/ping?apikey=<key>` in a browser (or request it with header `apikey: <key>`). An answer of `"ok"` means it's awake. Any other database answer, such as "permission denied", also means it's awake.
3. Wait about 30 seconds, then retry the SQL with `execute_sql` (e.g. `select 1`).
4. If it still fails after a few minutes, tell Dinis to open the Supabase dashboard and restore or restart the project.
