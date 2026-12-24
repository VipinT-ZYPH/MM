// Who can see which leads.
//   admin   - every lead
//   manager - every lead in their team
//   member  - leads in their team that are assigned to them or unassigned
export function leadScope(user) {
  // Admin sees every lead across both teams.
  if (user.role === 'admin') return { where: '1 = 1', params: [] };

  // Managers see every lead in their own team, including leads owned by others.
  if (user.role === 'manager') {
    return { where: 'leads.team = ?', params: [user.team] };
  }

  // Members see their team's leads that they own, plus unowned leads in their team.
  return {
    where: 'leads.team = ? AND (leads.owner_id = ? OR leads.owner_id IS NULL)',
    params: [user.team, user.id],
  };
}