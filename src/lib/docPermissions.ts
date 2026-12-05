import type {
  DmsState,
  DocumentAnnotation,
  DocumentPermissionLevel,
  DocumentRecord,
  RolePermissionMatrix,
  UserAccount,
} from '../types/dms';

const PERM_RANK: Record<DocumentPermissionLevel, number> = {
  Viewer: 1,
  Commenter: 2,
  Editor: 3,
  Owner: 4,
};

export function isIsoExpired(iso?: string): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  return ts < Date.now();
}

export function resolveEffectiveDocPermission(
  doc: DocumentRecord,
  user: UserAccount,
  rolePerms: RolePermissionMatrix,
  state?: Pick<DmsState, 'systemGroups' | 'adConfig'>
): DocumentPermissionLevel | null {
  if (!rolePerms.moduleMatrix.documentManagement.view && !rolePerms.permissions.documentsRead) {
    return null;
  }

  // Super Admin, Director General, or explicit document owner hold full Owner control
  if (
    user.roleId === 'super_admin' ||
    rolePerms.roleId === 'super_admin' ||
    user.roleId === 'director_general' ||
    rolePerms.roleId === 'director_general' ||
    doc.ownerId === user.id
  ) {
    return 'Owner';
  }

  let best: DocumentPermissionLevel | null = null;
  const raise = (candidate: DocumentPermissionLevel) => {
    if (!best || PERM_RANK[candidate] > PERM_RANK[best]) {
      best = candidate;
    }
  };

  // Match active document share entries (individual user, AD user, group, or OU)
  const matchingGroupIds = new Set(
    (state?.systemGroups || [])
      .filter((g) => g.departmentEn === user.departmentEn)
      .map((g) => g.id)
  );
  // Also match AD group mappings if user's roleId is mapped
  (state?.adConfig?.groupMappings || []).forEach((m) => {
    if (m.roleId === user.roleId || user.assignedRoles?.includes(m.roleId)) {
      const matched = (state?.systemGroups || []).find((g) => g.adGroupCn === m.adGroupCn);
      if (matched) matchingGroupIds.add(matched.id);
    }
  });

  for (const share of doc.shares || []) {
    if (share.status !== 'Active' || isIsoExpired(share.expiresAtIso)) continue;
    const isMatch =
      ((share.principalType === 'user' || share.principalType === 'ad_user') &&
        share.principalId === user.id) ||
      (share.principalType === 'org_unit' && share.principalId === user.organizationalUnit) ||
      (share.principalType === 'group' && matchingGroupIds.has(share.principalId));

    if (isMatch) {
      raise(share.permission);
    }
  }

  // Link share fallback (Ministry Domain or Anyone with Link)
  if (doc.linkShare && doc.linkShare.accessMode !== 'Restricted' && !isIsoExpired(doc.linkShare.expiresAtIso)) {
    raise(doc.linkShare.linkPermission);
  }

  // Organizational RBAC baseline if no explicit share restricted them lower
  if (!best) {
    if (rolePerms.moduleMatrix.documentManagement.manage) {
      raise('Editor');
    } else if (
      rolePerms.moduleMatrix.documentManagement.edit &&
      (rolePerms.orgScope === 'Ministry-Wide' || doc.departmentEn === user.departmentEn)
    ) {
      raise('Editor');
    } else if (rolePerms.moduleMatrix.documentManagement.view) {
      raise('Viewer');
    }
  }

  // Read-only roles (e.g. Auditor without write permission) cannot exceed Viewer on edits
  if (best && !rolePerms.permissions.documentsWrite && PERM_RANK[best] > PERM_RANK.Viewer) {
    if (rolePerms.roleId === 'auditor') {
      return 'Viewer';
    }
  }

  return best;
}

export function canCommentOnDoc(level: DocumentPermissionLevel | null): boolean {
  return Boolean(level && PERM_RANK[level] >= PERM_RANK.Commenter);
}

export function canEditDoc(level: DocumentPermissionLevel | null): boolean {
  return Boolean(level && PERM_RANK[level] >= PERM_RANK.Editor);
}

export function canShareOrManageDoc(
  level: DocumentPermissionLevel | null,
  rolePerms: RolePermissionMatrix
): boolean {
  return (
    level === 'Owner' ||
    level === 'Editor' ||
    rolePerms.moduleMatrix.documentManagement.manage ||
    rolePerms.roleId === 'super_admin'
  );
}

export function canViewAnnotation(
  ann: DocumentAnnotation,
  viewerUserId: string
): boolean {
  if (ann.visibility === 'private') {
    return ann.authorId === viewerUserId;
  }
  return true;
}

export function canModifyAnnotation(
  ann: DocumentAnnotation,
  user: UserAccount,
  docLevel: DocumentPermissionLevel | null
): boolean {
  if (ann.visibility === 'private') {
    return ann.authorId === user.id;
  }
  if (!docLevel) return false;
  if (ann.authorId === user.id && PERM_RANK[docLevel] >= PERM_RANK.Commenter) return true;
  return PERM_RANK[docLevel] >= PERM_RANK.Editor;
}

export function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9._-]+)/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
}
