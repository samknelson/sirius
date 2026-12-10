import { createContext, useContext, type ReactNode } from "react";

/** Read-only presentation supplied through the existing component wrappers. */
export interface TableFilterChip {
  key: string;
  label: string;
  /** Explicit removal from the owning editor, never an availability reset. */
  reset?: Record<string, unknown>;
}

export interface ContributedTableSection {
  table: string;
  id: string;
  columnCount: number;
  groupHeaders?: ReactNode;
  filterChips?: readonly TableFilterChip[];
  headers: ReactNode;
  cells(record: { id: string }): ReactNode;
}

const TableSectionsContext = createContext<readonly ContributedTableSection[]>([]);

export function useTableSections(table: string): readonly ContributedTableSection[] {
  return useContext(TableSectionsContext).filter(section => section.table === table);
}

export function TableSectionsProvider({ sections, children }: {
  sections: readonly ContributedTableSection[];
  children: ReactNode;
}) {
  const inherited = useContext(TableSectionsContext);
  return <TableSectionsContext.Provider value={[...inherited, ...sections]}>
    {children}
  </TableSectionsContext.Provider>;
}

/** The host keeps its state above the optional providers, including while loading. */
export function ReadTableSections({ table, enabled = true, children }: {
  table: string;
  enabled?: boolean;
  children(sections: readonly ContributedTableSection[]): ReactNode;
}) {
  const sections = useContext(TableSectionsContext);
  return children(enabled ? sections.filter(section => section.table === table) : []);
}
