export interface LedgerAccountBase {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface LedgerAccount extends LedgerAccountBase {
  currencyCode: string;
  gatewayConfigId: string | null;
  siriusId: string | null;
}

export interface LedgerAccountWithDetails extends LedgerAccount {
  data?: {
    icon?: string;
    iconColor?: string;
    invoicesEnabled?: boolean;
    invoiceHeader?: string;
    invoiceFooter?: string;
    summarizeByEa?: boolean;
  } | null;
}

export interface LedgerNotification {
  type: "created" | "updated" | "deleted";
  amount: string;
  previousAmount?: string;
  description: string;
}
