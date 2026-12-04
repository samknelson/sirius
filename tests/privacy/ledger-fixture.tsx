import { Route, Switch } from "wouter";
import AccountParticipants from "@/pages/account-participants";
import AccountTransactions from "@/pages/config/ledger/account-transactions";
import { LedgerTransactionsView } from "@/components/ledger/LedgerTransactionsView";
import { PageTitleProvider } from "@/contexts/PageTitleContext";
import { MaskModeControl } from "@/privacy/MaskMode";
import { AuthProvider } from "@/contexts/AuthContext";

/** Real affected pages, with fictional HTTP data and only tab-access chrome stubbed. */
export function LedgerFixture() {
  return <AuthProvider><PageTitleProvider>
    <MaskModeControl />
    <Switch>
      <Route path="/ledger/accounts/:id/participants" component={AccountParticipants} />
      <Route path="/ledger/accounts/:id/transactions" component={AccountTransactions} />
      <Route path="/shared-transactions">
        <LedgerTransactionsView baseUrl="/api/ledger/accounts/account-fixture/transactions" title="Shared Transactions" csvFilename="shared" />
      </Route>
    </Switch>
  </PageTitleProvider></AuthProvider>;
}
