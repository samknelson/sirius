import {
  init_config_adapter,
  init_singleton_seeder
} from "./chunk-PQGL4OB5.js";
import {
  init_gating,
  init_registry
} from "./chunk-ZCCRDS4B.js";
import {
  init_plugin_config_cache
} from "./chunk-OG3LKGEB.js";
import {
  init_kinds
} from "./chunk-BZPZVCX3.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/_core/types.ts
var init_types = __esm({
  "server/plugins/_core/types.ts"() {
    "use strict";
  }
});

// server/plugins/_core/index.ts
var init_core = __esm({
  "server/plugins/_core/index.ts"() {
    init_types();
    init_gating();
    init_registry();
    init_kinds();
    init_config_adapter();
    init_plugin_config_cache();
    init_singleton_seeder();
  }
});

export {
  init_core
};
