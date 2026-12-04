/**
 * Policy Loader
 * 
 * Imports all policy files to register them with the policy registry.
 * This file should be imported once during server startup.
 */

import './core/authenticated';
import './core/admin';
import './core/staff';
import './core/masquerade';

import './ledger/stripe-employer';
import './ledger/ea/view';
import './ledger/ea/edit';

import './employer/manage';
import './employer/view';
import './employer/mine';
import './employer/ledger';

import './worker/list';
import './worker/view';
import './worker/edit';
import './worker/mine';
import './worker/ledger';
import './worker/ledger-pay';
import './worker/ledger-methods';
import './employer/ledger-pay';
import './employer/ledger-methods';
import './worker/comm';
import './comm/view';
import './worker/cobra';
import './worker/dp';
import './worker/dc';

import './trust/provider/ledger';
import './trust/provider/mine';

import './cardcheck/view';
import './cardcheck/edit';

import './esig/view';
import './esig/edit';

import './file/upload';
import './file/read';
import './file/update';
import './file/delete';

import './contact/view';
import './contact/edit';
import './contact/email-edit';

import './employer/dispatch';
import './employer/dispatch/manage';
import './dispatch/manage';
import './dispatch/job-employer-contacts';

import './bulk/edit';

import './facility/view';
import './facility/edit';


export { getAllPolicies, getPolicy, hasPolicy } from './index';
