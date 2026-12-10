import { createContext, useContext } from "react";

/** Optional query inputs only; both evaluation and purchase still authorize on the server. */
export const REQUEST_EFFECTIVE_DATE_INPUTS_SLOT = "request.effective-date.inputs";
export const RequestEffectiveDateInputsContext = createContext<Readonly<Record<string, string>>>({});
export const useRequestEffectiveDateInputs = () => useContext(RequestEffectiveDateInputsContext);
