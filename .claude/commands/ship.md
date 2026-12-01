---
description: Check, preview and release the current branch
---
Release the current branch of ShiftSync, following "Shipping" in CLAUDE.md:

1. Make sure we are not on `main`. If there are uncommitted changes, commit them with a clear message.
2. Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. Fix anything that fails before going on.
3. If `supabase/migrations/` has a file that isn't applied yet (compare with the live migration list via Supabase MCP `list_migrations`), say so.
4. Push the branch and open or update the pull request, describing the change in plain language for Dinis.
5. Wait for CI and the Vercel preview. Check the preview's `/demo` in Manager and Staff view at desktop and phone width. Create a Vercel share link so Dinis can open it without logging in.
6. Summarise for Dinis: what changed for users, the preview link, and anything risky. Then ask before applying migrations (first) and merging (second). After merging, confirm the production deployment is READY and the live site loads.
