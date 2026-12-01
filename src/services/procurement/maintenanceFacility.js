// Maintenance & Facility purchases (docs/procurement-maintenance-facility.md).
// A purchase request whose category is "Maintenance & Facility" holds only
// maintenance and facility items; they go to GA purchase orders of their own,
// which have no goods receiving (only purchase realizations) and never reach
// inventory. Other purchase requests and orders are unchanged.
const MAINTENANCE_FACILITY_CATEGORY = "Maintenance & Facility";
const MAINTENANCE_FACILITY_ITEM_CATEGORIES = ["maintenance", "facility"];
// Maintenance item: an item from inventory, or a job typed by hand.
const MAINTENANCE_ITEM_TYPES = ["item", "non item"];
const MAINTENANCE_TYPES = ["Routine Maintenance", "Urgent Maintenance"];
// GA purchase order kinds: never mixed in one order (P3).
const ORDER_TYPES = ["general", "maintenance & facility"];

// The header category, compared without case or surrounding spaces (P2).
const isMaintenanceFacility = (category) =>
  String(category ?? "").trim().toLowerCase() === MAINTENANCE_FACILITY_CATEGORY.toLowerCase();

// Order type of a purchase request item, from its item category (not from the
// header text, so older items keep the general flow).
const orderTypeOf = (item) =>
  MAINTENANCE_FACILITY_ITEM_CATEGORIES.includes(item?.item_category) ? "maintenance & facility" : "general";

module.exports = {
  MAINTENANCE_FACILITY_CATEGORY,
  MAINTENANCE_FACILITY_ITEM_CATEGORIES,
  MAINTENANCE_ITEM_TYPES,
  MAINTENANCE_TYPES,
  ORDER_TYPES,
  isMaintenanceFacility,
  orderTypeOf,
};
