import assert from "node:assert/strict"
import {
  ALL_MODULE_KEYS,
  CALENDAR_EDIT_KEY,
  canEditCalendar,
  getEffectiveModules,
  isKnownModuleKey,
  type UserOverride,
} from "../src/lib/access/modules"

const allowEdit: UserOverride = { moduleKey: CALENDAR_EDIT_KEY, effect: "ALLOW" }
const allowCalendar: UserOverride = { moduleKey: "calendario", effect: "ALLOW" }
const denyCalendar: UserOverride = { moduleKey: "calendario", effect: "DENY" }
const grants = { VENDEDOR: ["orcamento"], CAMPO: ["calendario"] }

function session(roles: string[], overrides: UserOverride[] = []) {
  return { roles, modules: [...getEffectiveModules(roles, grants, overrides)] }
}

assert.equal(isKnownModuleKey(CALENDAR_EDIT_KEY), false)
assert.equal(ALL_MODULE_KEYS.includes(CALENDAR_EDIT_KEY), false)
assert.equal(canEditCalendar(null), false)
assert.equal(canEditCalendar(session([])), false)
assert.equal(canEditCalendar(session(["DEV"])), false)
assert.equal(canEditCalendar(session(["ADMIN"])), true)
assert.equal(canEditCalendar(session(["gerente", "VENDEDOR"])), true)
assert.equal(canEditCalendar(session(["GERENTE"], [denyCalendar])), false)
assert.equal(canEditCalendar(session(["SEM_RESTRICOES"])), false)
assert.equal(canEditCalendar(session(["CAMPO"])), false)
assert.equal(canEditCalendar(session(["VENDEDOR"], [allowEdit])), false)
assert.equal(canEditCalendar(session(["VENDEDOR"], [allowCalendar])), false)
assert.equal(canEditCalendar(session(["CAMPO"], [allowEdit, denyCalendar])), false)
assert.equal(canEditCalendar(session(["CAMPO"], [denyCalendar, allowEdit])), false)
assert.equal(canEditCalendar(session(["CAMPO"], [allowEdit])), true)
assert.equal(canEditCalendar(session(["CAMPO"], [])), false)
const editor = session(["VENDEDOR"], [allowCalendar, allowEdit])
assert.equal(canEditCalendar(editor), true)
assert.deepEqual(editor.modules.sort(), ["calendario", CALENDAR_EDIT_KEY, "orcamento"].sort())
// A edição individual não altera nenhuma concessão nem negação de outros módulos.
for (const moduleKey of ALL_MODULE_KEYS) {
  for (const effect of ["ALLOW", "DENY"] as const) {
    const overrides: UserOverride[] = [{ moduleKey, effect }]
    if (moduleKey !== "calendario") overrides.push(allowCalendar)
    const before = session(["VENDEDOR"], overrides)
    const after = session(["VENDEDOR"], [...overrides, allowEdit])
    assert.deepEqual(after.modules.filter((key) => key !== CALENDAR_EDIT_KEY), before.modules)
    assert.equal(canEditCalendar(after), before.modules.includes("calendario"))
  }
}
const roleOnly = getEffectiveModules(["CAMPO"], { CAMPO: ["calendario", CALENDAR_EDIT_KEY] })
assert.equal(roleOnly.has(CALENDAR_EDIT_KEY), false)

console.log("Permissões de edição do calendário verificadas.")
