const Department = require("../../models/Department");
const { departments: presets } = require("../../config/routing");
const { DEPARTMENT_CODE } = require("../../config/corruption");

// These are the application's existing department presets, not invented wards or
// assignments. Classification must also work before an administrator imports coverage.
async function getRoutingCatalog(session) {
  const query = Department.find();
  if (session) query.session(session);
  const configured = await query.lean();
  const catalog = new Map(Object.entries(presets).map(([code, preset]) => [code, {
    code, name: preset.name, categoriesHandled: preset.categories, isActive: true,
  }]));
  for (const department of configured) catalog.set(department.code, department);
  return [...catalog.values()].filter((department) => department.isActive !== false && department.code !== DEPARTMENT_CODE);
}

async function registerDepartment(department) {
  if (department._id) return department;
  const registered = await Department.findOneAndUpdate({ code: department.code }, {
    $setOnInsert: { name: department.name, categoriesHandled: department.categoriesHandled, isActive: true },
  }, { upsert: true, returnDocument: "after", runValidators: true });
  if (registered.isActive === false) throw Object.assign(new Error("The selected department is inactive. Check the department again."), { statusCode: 400 });
  return registered;
}

const publicDepartment = (department) => ({ code: department.code, name: department.name,
  category: department.categoriesHandled?.[0] || presets[department.code]?.categories[0] || "other" });

module.exports = { getRoutingCatalog, registerDepartment, publicDepartment };
