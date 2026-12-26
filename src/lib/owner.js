// The owner of a business is whoever created it, until they hand it over.
// Same rule as is_org_owner() in the database: with no owner left, any manager counts.
export function ownerId(org, members) {
  return members.some(m => m.id === org.created_by && m.role === 'admin') ? org.created_by : null
}
export function isOwner(org, members, userId) {
  const owner = ownerId(org, members)
  return owner ? owner === userId : members.some(m => m.id === userId && m.role === 'admin')
}
