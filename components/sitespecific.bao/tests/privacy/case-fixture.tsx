import { Route, Switch } from "wouter";
import BaoCobraCases from "../../client/src/pages/sitespecific/bao/cobra-cases";
import BaoCobraCaseView from "../../client/src/pages/sitespecific/bao/cobra-case-view";
import BaoCases from "../../client/src/pages/sitespecific/bao/cases";
import BaoCaseDetail from "../../client/src/pages/sitespecific/bao/case-detail";
import CaseListPanel from "../../client/src/components/sitespecific/bao/CaseListPanel";
import BaoDpWorkersPage from "../../client/src/pages/sitespecific/bao/dp-workers";
import { PageTitleProvider } from "@/contexts/PageTitleContext";
import { MaskModeControl } from "@/privacy/MaskMode";
import { AuthProvider } from "@/contexts/AuthContext";

/** Real owned pages with fictional HTTP data and only tab-access chrome stubbed. */
export function BaoCaseFixture() {
  return <AuthProvider><PageTitleProvider>
    <MaskModeControl />
    <Switch>
      <Route path="/cobra/cases" component={BaoCobraCases} />
      <Route path="/cobra/cases/:id" component={BaoCobraCaseView} />
      <Route path="/bao/cases" component={BaoCases} />
      <Route path="/bao/cases/:id" component={BaoCaseDetail} />
      <Route path="/bao/dp/workers" component={BaoDpWorkersPage} />
      <Route path="/shared-cases"><CaseListPanel /></Route>
    </Switch>
  </PageTitleProvider></AuthProvider>;
}
