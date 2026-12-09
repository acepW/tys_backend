// Maintenance & Facility purchases (docs/procurement-maintenance-facility.md).
// A purchase request whose category is "Maintenance & Facility" holds only
// maintenance and facility items; they go to GA purchase orders of their own,
// which have no goods receiving (only purchase realizations) and never reach
// inventory. Other purchase requests and orders are unchanged.
const MAINTENANCE_FACILITY_CATEGORY = "Maintenance & Facility";
const MAINTENANCE_FACILITY_ITEM_CATEGORIES = ["maintenance", "facility"];
// Maintenance item: equipment from inventory, or a job typed by hand (non
// equipment). Named item / non item before 2026-12-09 (P11).
const MAINTENANCE_ITEM_TYPES = ["equipment", "non equipment"];
// Old values still accepted from the body and stored as the new ones (P11).
const MAINTENANCE_ITEM_TYPE_ALIASES = { item: "equipment", "non item": "non equipment" };
// Installation Maintenance since 2026-12-09 (P12).
const MAINTENANCE_TYPES = ["Routine Maintenance", "Urgent Maintenance", "Installation Maintenance"];
// Master of maintenance and facility jobs (P13): job_type of a typed job.
const JOB_TYPES = ["maintenance", "facility"];
// GA purchase order kinds: never mixed in one order (P3).
const ORDER_TYPES = ["general", "maintenance & facility"];

// The header category, compared without case or surrounding spaces (P2).
const isMaintenanceFacility = (category) =>
  String(category ?? "").trim().toLowerCase() === MAINTENANCE_FACILITY_CATEGORY.toLowerCase();

// Order type of a purchase request item, from its item category (not from the
// header text, so older items keep the general flow).
const orderTypeOf = (item) =>
  MAINTENANCE_FACILITY_ITEM_CATEGORIES.includes(item?.item_category) ? "maintenance & facility" : "general";

// A maintenance item type from the body, old names mapped to the new ones (P11).
const maintenanceItemTypeOf = (value) => MAINTENANCE_ITEM_TYPE_ALIASES[value] ?? value;

// A typed job (maintenance non equipment, facility) and its master job_type (P13).
const jobTypeOf = (item) => {
  if (item?.item_category === "facility") return "facility";
  if (item?.item_category === "maintenance" && item.maintenance_item_type === "non equipment") return "maintenance";
  return null;
};

module.exports = {
  MAINTENANCE_FACILITY_CATEGORY,
  MAINTENANCE_FACILITY_ITEM_CATEGORIES,
  MAINTENANCE_ITEM_TYPES,
  MAINTENANCE_ITEM_TYPE_ALIASES,
  MAINTENANCE_TYPES,
  JOB_TYPES,
  ORDER_TYPES,
  isMaintenanceFacility,
  orderTypeOf,
  maintenanceItemTypeOf,
  jobTypeOf,
};
