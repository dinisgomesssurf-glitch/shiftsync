-- Security fix (found in the 7 Dec 2026 security review).
-- The live policy "Users add themselves to org" let any signed-in user insert a
-- row into organization_members for ANY business id, with ANY role. A staff
-- member (or someone who was removed) knows their business id, so they could
-- leave and re-add themselves as role 'admin' (Manager) and then read pay,
-- change the rota, remove people or delete the business.
--
-- The app never inserts into organization_members directly: it uses the
-- create_organization and join_organization_by_code functions, which run as
-- SECURITY DEFINER and are not affected by RLS. So the policy can simply go.
-- The same applies to direct inserts into organizations.
drop policy if exists "Users add themselves to org" on public.organization_members;
drop policy if exists "Authenticated can create orgs" on public.organizations;

-- Managers can still change roles and hours of people in their own business
-- ("Admins manage members"); make the check on the new row explicit.
drop policy if exists "Admins manage members" on public.organization_members;
create policy "Admins manage members" on public.organization_members for update
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));
