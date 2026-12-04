// server/modules/edls/snapshot-decode.ts
function decodeEdlsSheetSnapshot(node) {
  switch (node.version) {
    case 1:
      return decodeV1(node.data);
    default:
      throw new Error(`Unsupported edls_sheet snapshot version: ${node.version}`);
  }
}
function decodeCrewNode(crewNode) {
  switch (crewNode.version) {
    case 1: {
      const { assignments: assignmentNodes, ...crew } = crewNode.data;
      const assignments = (assignmentNodes ?? []).map(decodeAssignmentNode);
      return { crew, assignments };
    }
    default:
      throw new Error(`Unsupported edls_crew snapshot version: ${crewNode.version}`);
  }
}
function decodeAssignmentNode(assignmentNode) {
  switch (assignmentNode.version) {
    case 1:
      return assignmentNode.data;
    default:
      throw new Error(`Unsupported edls_assignment snapshot version: ${assignmentNode.version}`);
  }
}
function decodeV1(data) {
  const { crews: crewNodes, ...sheet } = data;
  const crews = [];
  const assignments = [];
  for (const crewNode of crewNodes ?? []) {
    const decoded = decodeCrewNode(crewNode);
    crews.push(decoded.crew);
    assignments.push(...decoded.assignments);
  }
  return { sheet, crews, assignments };
}

export {
  decodeEdlsSheetSnapshot
};
