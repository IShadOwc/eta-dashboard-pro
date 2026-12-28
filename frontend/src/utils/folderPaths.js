const sortByName = (a, b) =>
  (a.name || '').localeCompare(b.name || '', 'pl', { numeric: true, sensitivity: 'base' });

export function getFolderFullPath(folderId, folders) {
  if (!folderId || !Array.isArray(folders) || folders.length === 0) return '';
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts = [];
  const visited = new Set();
  let current = byId.get(folderId);

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    parts.unshift(current.name);
    current = current.parent_id ? byId.get(current.parent_id) : null;
  }

  return parts.join(' / ');
}

export function getFoldersWithPaths(folders) {
  if (!Array.isArray(folders) || folders.length === 0) return [];

  const byId = new Map(folders.map((f) => [f.id, f]));
  const childrenByParent = new Map();

  for (const folder of folders) {
    const parentKey = folder.parent_id && byId.has(folder.parent_id) ? folder.parent_id : null;
    if (!childrenByParent.has(parentKey)) {
      childrenByParent.set(parentKey, []);
    }
    childrenByParent.get(parentKey).push(folder);
  }

  const result = [];
  const visited = new Set();

  const traverse = (parentKey, parentPath) => {
    const children = (childrenByParent.get(parentKey) || []).slice().sort(sortByName);
    for (const folder of children) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);
      const fullPath = parentPath ? `${parentPath} / ${folder.name}` : folder.name;
      result.push({ ...folder, fullPath });
      traverse(folder.id, fullPath);
    }
  };

  traverse(null, '');

  // Fallback for any folders in a cycle so none are lost
  for (const folder of folders) {
    if (!visited.has(folder.id)) {
      result.push({ ...folder, fullPath: getFolderFullPath(folder.id, folders) || folder.name });
    }
  }

  return result;
}
