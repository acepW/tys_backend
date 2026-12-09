const express = require("express");
const router = express.Router();

// Import all routes
//sync
const syncRoutes = require("./sync.route");

//master data
const categoryRoutes = require("./category.route");
const companyRoutes = require("./company.route");
const productRoutes = require("./product.route");
const customerRoutes = require("./customer.route");
const divisionRoutes = require("./division.route");
const departmentRoutes = require("./department.route");
const positionRoute = require("./position.route");
const levelRoute = require("./level.route");
const meetingRoomRoute = require("./meetingRoom.route");
const flowProcessRoutes = require("./flowProcess.route");
const clauseRoute = require("./clause.route");
const userRoute = require("./user.route");
const menuRoute = require("./menu.route");
const positionMenuRoute = require("./positionMenu.route");
const serviceCodeRoute = require("./serviceCode.route");
const governmentCostRoutes = require("./governmentCost.route");
const taxRoutes = require("./tax.route");
const attendanceDeviceRoutes = require("./attendanceDevice.route");
const employeeRoutes = require("./employee.route");
const attendanceRoutes = require("./attendance.route");
const holidayRoutes = require("./holiday.route");
const workScheduleRoutes = require("./workSchedule.route");
const evaluationRoutes = require("./evaluation.route");
const leaveRequestRoutes = require("./leaveRequest.route");
const leaveTypeRoutes = require("./leaveType.route");

//service pricing
const servicePricingRoutes = require("./servicePricing.route");
const projectPlanRoutes = require("./projectPlan.route");
const servicePricingGovernmentCostRoutes = require("./servicePricingGovernmentCost.route");

//Quotation
const quotationRoutes = require("./quotation.route");

//contract
const contactRoutes = require("./contract.route");
const contactServiceRoutes = require("./contractService.route");
const contactProjectPlanRoutes = require("./contractProjectPlan.route");

//invoice
const invoiceRoutes = require("./invoice.route");

//debit note
const debitNoteRoutes = require("./debitNote.route");

//payment request
const paymentRequestRoutes = require("./paymentRequest.route");
const purchaseRequestRoutes = require("./purchaseRequest.route");
const gaPurchaseOrderRoutes = require("./gaPurchaseOrder.route");
const inventoryRoutes = require("./inventory.route");
const inventoryLocationRoutes = require("./inventoryLocation.route");
const masterItemRoutes = require("./masterItem.route");
const maintenanceFacilityJobRoutes = require("./maintenanceFacilityJob.route");
const inventoryMovementRoutes = require("./inventoryMovement.route");
const inventoryRequestRoutes = require("./inventoryRequest.route");
const inventoryOpnameRoutes = require("./inventoryOpname.route");
const recruitmentRoutes = require("./recruitment.route");

//report
const reportInvoiceRoutes = require("./reportInvoice.route");

//approval flow
const approvalFlowRoutes = require("./approvalFlow.route");
const myTaskRoutes = require("./myTask.route");

//vendor
const vendorRoutes = require("./vendor.route");
const vendorEditRoutes = require("./vendorEdit.route");

//PreOrder
const preOrderRoutes = require("./preOrder.route");

//file upload
const fileUploadRoutes = require("./fileUpload.route");

// Use routes
//sync
router.use("/sync", syncRoutes);

//master data
router.use("/categories", categoryRoutes);
router.use("/companies", companyRoutes);
router.use("/products-header", productRoutes);
router.use("/customers", customerRoutes);
router.use("/divisions", divisionRoutes);
router.use("/departments", departmentRoutes);
router.use("/positions", positionRoute);
router.use("/levels", levelRoute);
router.use("/meeting-rooms", meetingRoomRoute);
router.use("/flow-process", flowProcessRoutes);
router.use("/clauses", clauseRoute);
router.use("/users", userRoute);
router.use("/menus", menuRoute);
router.use("/position-menus", positionMenuRoute);
router.use("/service-codes", serviceCodeRoute);
router.use("/government-costs", governmentCostRoutes);
router.use("/taxes", taxRoutes);
router.use("/attendance-devices", attendanceDeviceRoutes);
router.use("/employees", employeeRoutes);
router.use("/attendances", attendanceRoutes);
router.use("/holidays", holidayRoutes);
router.use("/work-schedules", workScheduleRoutes);
router.use("/evaluations", evaluationRoutes);
router.use("/leave-requests", leaveRequestRoutes);
router.use("/leave-types", leaveTypeRoutes);

//service pricing
router.use("/service-pricing", servicePricingRoutes);
router.use("/project-plans", projectPlanRoutes);
router.use(
  "/service-pricing-government-cost",
  servicePricingGovernmentCostRoutes,
);

//quotation
router.use("/quotations", quotationRoutes);

//contract
router.use("/contracts", contactRoutes);
router.use("/contracts-services", contactServiceRoutes);
router.use("/contracts/project-plans", contactProjectPlanRoutes);

//invoice
router.use("/invoices", invoiceRoutes);

//debit note
router.use("/debit-notes", debitNoteRoutes);

//payment request
router.use("/payment-requests", paymentRequestRoutes);
router.use("/purchase-requests", purchaseRequestRoutes);
router.use("/ga-purchase-orders", gaPurchaseOrderRoutes);
router.use("/inventories", inventoryRoutes);
router.use("/inventory-locations", inventoryLocationRoutes);
router.use("/master-items", masterItemRoutes);
router.use("/maintenance-facility-jobs", maintenanceFacilityJobRoutes);
router.use("/inventory-movements", inventoryMovementRoutes);
router.use("/inventory-requests", inventoryRequestRoutes);
router.use("/inventory-opnames", inventoryOpnameRoutes);
router.use("/recruitment", recruitmentRoutes);

//report
router.use("/report-invoices", reportInvoiceRoutes);
router.use("/report-credit-notes", require("./reportCreditNote.route"));
router.use("/invoice-paid-cancellations", require("./invoicePaidCancellation.route"));
router.use("/credit-notes", require("./creditNote.route"));

//approval flow
router.use("/approval-flows", approvalFlowRoutes);
router.use("/my-tasks", myTaskRoutes);

//vendor
router.use("/vendors", vendorRoutes);
router.use("/vendor-edits", vendorEditRoutes);

//preOrder
router.use("/pre-orders", preOrderRoutes);

//file upload
router.use("/uploads", fileUploadRoutes);

// API Documentation route
router.get("/", (req, res) => {
  res.json({
    message: "ERP Backend API",
    version: "1.0.0",
    endpoints: {
      sync: "/api/sync",
      //master data
      categories: "/api/categories",
      companies: "/api/companies",
      products: "/api/products-header",
      customers: "/api/customers",
      divisions: "/api/divisions",
      departments: "/api/departments",
      positions: "/api/positions",
      levels: "/api/levels",
      meetingRooms: "/api/meeting-rooms",
      flowProcess: "/api/flow-process",
      clauses: "/api/clauses",
      users: "/api/users",
      menus: "/api/menus",
      positionMenus: "/api/position-menus",
      serviceCodes: "/api/service-codes",
      taxes: "/api/taxes",
      attendanceDevices: "/api/attendance-devices",
      employees: "/api/employees",
      attendances: "/api/attendances",
      holidays: "/api/holidays",
      workSchedules: "/api/work-schedules",
      evaluations: "/api/evaluations",
      leaveRequests: "/api/leave-requests",
      leaveTypes: "/api/leave-types",

      //service pricing
      servicePricing: "/api/service-pricing",
      projectPlans: "/api/project-plans",

      //quotation
      quotation: "api/quotations",

      //contract
      contract: "api/contracts",
      contractService: "api/contracts-services",
      contractProjectPlan: "api/contracts/project-plans",

      //invoice
      invoice: "api/invoices",

      //debit note
      debitNote: "/api/debit-notes",

      //payment request
      paymentRequest: "/api/payment-requests",

      //report
      reportInvoice: "/api/report-invoices",
      reportCreditNote: "/api/report-credit-notes",

      //approval flow
      approvalFlow: "/api/approval-flows",
      myTask: "/api/my-tasks",

      //vendor
      vendors: "/api/vendors",
      vendorEdits: "/api/vendor-edits",

      //preOrder
      preOrders: "/api/pre-orders",

      //file upload
      fileUpload: "api/uploads",
    },
  });
});

module.exports = router;
