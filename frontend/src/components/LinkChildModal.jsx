import React from 'react';
import DocumentRelationModal from './DocumentRelationModal';

/**
 * LinkChildModal (Backward compatibility wrapper around DocumentRelationModal)
 */
const LinkChildModal = ({
  isOpen,
  onClose,
  parentDoc,
  allDocs = [],
  alreadyLinkedChildIds = [],
  onLink
}) => {
  return (
    <DocumentRelationModal
      isOpen={isOpen}
      onClose={onClose}
      mode="child"
      currentDoc={parentDoc}
      allDocs={allDocs}
      alreadyLinkedChildIds={alreadyLinkedChildIds}
      onLinkChild={onLink}
    />
  );
};

export default LinkChildModal;
