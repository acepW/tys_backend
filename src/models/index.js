const { db1, db2 } = require("../config/database");
//maser data
const CategoryModel = require("./category.model");
const CompanyModel = require("./company.model");
const ProductModel = require("./masterProduct/product.model");
const ProductFieldsModel = require("./masterProduct/productField.model");
const CustomerModel = require("./customer.model");
const DivisionModel = require("./division.model");
const DepartmentModel = require("./department/department.model");
const PositionModel = require("./position/position.model");
const LevelModel = require("./level.model");
const MeetingRoomModel = require("./meetingRoom.model");
const FlowProcessModel = require("./masterFlowProcess/flowProcess.model");
const ClauseTemplateModel = require("./masterClause/clauseTemplate.model");
const ClauseModel = require("./masterClause/clause.model");
const ClausePointModel = require("./masterClause/clausePoint.model");
const ClausePointSubModel = require("./masterClause/clausePointSub.model");
const ClausePointSubChildModel = require("./masterClause/clausePointSubChild.model");
const ClauseHeaderModel = require("./masterClause/clauseHeader.model");
const ClauseFooterModel = require("./masterClause/clauseFooter.model");
const UserModel = require("./user.model");
const MenuModel = require("./menu.model");
const PositionMenuModel = require("./position/positionMenu.model");
const ServiceCodeModel = require("./serviceCode.model");
const GovernmentCostModel = require("./masterGovernmentCost/governmentCost.model");
const TaxModel = require("./masterTax/tax.model");

// human resource
const AttendanceDeviceModel = require("./humanResource/attendanceDevice.model");
const EmployeeModel = require("./humanResource/employee.model");
const EmployeeEmergencyContactModel = require(
  "./humanResource/employeeEmergencyContact.model",
);
const EmployeeAllowanceModel = require("./humanResource/employeeAllowance.model");
const EmployeeFamilyMemberModel = require("./humanResource/employeeFamilyMember.model");
const EmployeeEducationModel = require("./humanResource/employeeEducation.model");
const AttendanceLogModel = require("./humanResource/attendanceLog.model");
const AttendanceModel = require("./humanResource/attendance.model");
const HolidayModel = require("./humanResource/holiday.model");
const WorkScheduleModel = require("./humanResource/workSchedule.model");
const EvaluationModel = require("./humanResource/evaluation.model");
const LeaveRequestModel = require("./humanResource/leaveRequest.model");
const LeaveTypeModel = require("./humanResource/leaveType.model");
const LeaveRequestVerificationProgressModel = require("./humanResource/leaveRequestVerificationProgress.model");
const RecruitmentRequestModel = require("./humanResource/recruitment/recruitmentRequest.model");
const RecruitmentRequestRevisionModel = require("./humanResource/recruitment/recruitmentRequestRevision.model");
const RecruitmentCandidateModel = require("./humanResource/recruitment/recruitmentCandidate.model");
const RecruitmentHrInterviewModel = require("./humanResource/recruitment/recruitmentHrInterview.model");
const RecruitmentUserInterviewModel = require("./humanResource/recruitment/recruitmentUserInterview.model");
const RecruitmentOfferingModel = require("./humanResource/recruitment/recruitmentOffering.model");
const RecruitmentContractModel = require("./humanResource/recruitment/recruitmentContract.model");
const RecruitmentVerificationProgressModel = require("./humanResource/recruitment/recruitmentVerificationProgress.model");
const RecruitmentReportItemModel = require("./humanResource/recruitment/recruitmentReportItem.model");
const MaintenanceFacilityJobModel = require("./purchaseRequest/maintenanceFacilityJob.model");
const RecruitmentReportTemplateModel = require("./humanResource/recruitment/recruitmentReportTemplate.model");
const RecruitmentReportTemplatePositionModel = require("./humanResource/recruitment/recruitmentReportTemplatePosition.model");
const RecruitmentPsychotestModel = require("./humanResource/recruitment/recruitmentPsychotest.model");
const RecruitmentInterviewScoreModel = require("./humanResource/recruitment/recruitmentInterviewScore.model");
const RecruitmentUserInterviewerModel = require("./humanResource/recruitment/recruitmentUserInterviewer.model");

const GovernmentCostFieldsModel = require("./masterGovernmentCost/governmentCostField.model");

//service pricing
const ServicePricingModel = require("./servicePricing/servicePricing.model");
const ServicePricingVariantModel = require("./servicePricing/servicePricingVarian.model");
const ProjectPlanModel = require("./servicePricing/projectPlan.model");
const ProjectPlanPointModel = require("./servicePricing/projectPlanPoint.model");
const ProjectPlanCostModel = require("./servicePricing/projectPlanCost.model");
const ServicePricingGovernmentCostModel = require("./servicePricing/servicePricingGovernmentCost.model");
const ServicePricingGovernmentCostTableModel = require("./servicePricing/servicePricingGovernmentCostTable.model");
const ServicePricingGovernmentCostFieldModel = require("./servicePricing/servicePricingGovernmentCostField.model");

//quotations
const QuotationModel = require("./quotation/quotation.model");
const QuotationCategoryModel = require("./quotation/quotationCategory.model");
const QuotationServiceModel = require("./quotation/quotationService.model");
const QuotationServiceSportingModel = require("./quotation/quotationServiceSupporting.model");
const QuotationProductModel = require("./quotation/quotationProduct.model");
const QuotationProductTableModel = require("./quotation/quotationProductTable.model");
const QuotationProductFieldModel = require("./quotation/quotationProductField.model");
const QuotationPaymentModel = require("./quotation/quotationPayment.model");
const QuotationPaymentListModel = require("./quotation/quotationPaymentList.model");
const QuotationPaymentServiceModel = require("./quotation/quotationPaymentService.model");
const QuotationVerificationProgressModel = require("./quotation/quotationVerificationProgress.model");
const QuotationGovernmentCostModel = require("./quotation/quotationGovernmentCost.model");
const QuotationGovernmentCostTableModel = require("./quotation/quotationGovernmentCostTable.model");
const QuotationGovernmentCostFieldModel = require("./quotation/quotationGovernmentCostField.model");

//contract
const ContractModel = require("./contract/contract.model");
const ContractServiceModel = require("./contract/contractService.model");
const ContractVerificationProgressModel = require("./contract/contactVerificationProgress.mode");
const ContractClauseModel = require("./contract/contractClause.model");
const ContractClauseHeaderModel = require("./contract/contractClauseHeader.model");
const ContractClauseFooterModel = require("./contract/contractClauseFooter.model");
const ContractClausePointModel = require("./contract/contractClausePoint.model");
const ContractClausePointSubModel = require("./contract/contractClausePointSub.model");
const ContractClausePointSubChildModel = require("./contract/contractClausePointSubChild.model");
const ContractClauseLogModel = require("./contract/contractClauseLog.model");
const ContractPaymentModel = require("./contract/contractPayment.model");
const ContractPaymentListModel = require("./contract/contractPaymentList.model");
const ContractPaymentServiceModel = require("./contract/contractPaymentService.model");
const ContractProjectPlanModel = require("./contract/contractProjectPlan.model");
const ContractProjectPlanPointModel = require("./contract/contractProjectPlanPoint.model");
const ContractProjectPlanCostModel = require("./contract/contractProjectPlanCost.model");

//invoice
const InvoiceModel = require("./invoice/invoice.model");
const InvoiceServiceModel = require("./invoice/invoiceService.model");
const InvoiceVerificationProgress = require("./invoice/invoiceVerificationProgress.model");
const IncomingInvoiceModel = require("./invoice/incomingInvoice.model");
const InvoicePaymentModel = require("./invoice/invoicePayment.model");
const InvoiceWithholdingTaxModel = require("./invoice/invoiceWithholdingTax.model");
const InvoiceCancellationModel = require("./invoice/invoiceCancellation.model");
const InvoicePaidCancellationModel = require("./invoice/invoicePaidCancellation.model");
const CreditNoteModel = require("./creditNote/creditNote.model");
const CreditNoteAllocationModel = require("./creditNote/creditNoteAllocation.model");

//debit note
const DebitNoteModel = require("./debitNote/debitNote.model");
const DebitNoteItemModel = require("./debitNote/debitNoteItem.model");
const IncomingDebitNoteModel = require("./debitNote/incomingDebitNote.model");
const DebitNoteVerificationProgressModel = require("./debitNote/debitNoteVerificationProgress.model");

//payment request
const PaymentRequestModel = require("./paymentRequest/paymentRequest.model");
const PaymentRequestExpenseModel = require("./paymentRequest/paymentRequestExpense.model");
const PaymentRequestServiceModel = require("./paymentRequest/paymentRequestService.model");
const PaymentRequestVerificationProgressModel = require("./paymentRequest/paymentRequestVerificationProgress.model");

const PurchaseRequestModel = require("./purchaseRequest/purchaseRequest.model");
const PurchaseRequestItemModel = require("./purchaseRequest/purchaseRequestItem.model");
const PurchaseRequestVerificationProgressModel = require("./purchaseRequest/purchaseRequestVerificationProgress.model");
const GaPurchaseOrderModel = require("./gaPurchaseOrder/gaPurchaseOrder.model");
const GaPurchaseOrderItemModel = require("./gaPurchaseOrder/gaPurchaseOrderItem.model");
const GaPurchaseOrderVerificationProgressModel = require("./gaPurchaseOrder/gaPurchaseOrderVerificationProgress.model");
const GaPurchaseOrderItemReceiptModel = require("./gaPurchaseOrder/gaPurchaseOrderItemReceipt.model");
const GaPurchaseOrderItemRealizationModel = require("./gaPurchaseOrder/gaPurchaseOrderItemRealization.model");
const GaPurchaseOrderItemReceiptUnitModel = require("./gaPurchaseOrder/gaPurchaseOrderItemReceiptUnit.model");

//inventory
const InventoryModel = require("./inventory/inventory.model");
const InventoryLocationModel = require("./inventory/inventoryLocation.model");
const MasterItemModel = require("./inventory/masterItem.model");
const InventoryMovementModel = require("./inventory/inventoryMovement.model");
const InventoryMovementVerificationProgressModel = require("./inventory/inventoryMovementVerificationProgress.model");
const InventoryHistoryModel = require("./inventory/inventoryHistory.model");
const InventoryRequestModel = require("./inventory/inventoryRequest.model");
const InventoryRequestUnitModel = require("./inventory/inventoryRequestUnit.model");
const InventoryRequestVerificationProgressModel = require("./inventory/inventoryRequestVerificationProgress.model");
const InventoryOpnameModel = require("./inventory/inventoryOpname.model");
const InventoryOpnameItemModel = require("./inventory/inventoryOpnameItem.model");
const InventoryOpnameItemDetailModel = require("./inventory/inventoryOpnameItemDetail.model");
const InventoryOpnameVerificationProgressModel = require("./inventory/inventoryOpnameVerificationProgress.model");

//vendor
const VendorModel = require("./vendor/vendor.model");
const VendorServiceModel = require("./vendor/vendorService.model");
const VendorItemModel = require("./vendor/vendorItem.model");
const VendorItemEditModel = require("./vendor/vendorItemEdit.model");
const VendorEditModel = require("./vendor/vendorEdit.model");
const VendorServiceEditModel = require("./vendor/vendorServiceEdit.model");
const VendorVerificationProgressModel = require("./vendor/vendorVerificationProgress.model");

//preorder
const PreOrderModel = require("./preOrder/preOrder.model");
const PreOrderCategoryModel = require("./preOrder/preOrderCategory.model");
const PreOrderServiceModel = require("./preOrder/preOrderService.model");
const PreOrderServiceSupportingModel = require("./preOrder/preOrderServiceSupporting.model");
const PreOrderProductModel = require("./preOrder/preOrderProduct.model");
const PreOrderProductTableModel = require("./preOrder/preOrderProductTable.model");
const PreOrderProductFieldModel = require("./preOrder/preOrderProductField.model");
const PreOrderPaymentModel = require("./preOrder/preOrderPayment.model");
const PreOrderPaymentListModel = require("./preOrder/preOrderPaymentList.model");
const PreOrderPaymentServiceModel = require("./preOrder/preOrderPaymentService.model");
const PreOrderVerificationProgressModel = require("./preOrder/preOrderVerificationProgress.model");
const PreOrderGovernmentCostModel = require("./preOrder/preOrderGovernmentCost.model");
const PreOrderGovernmentCostTableModel = require("./preOrder/preOrderGovernmentCostTable.model");
const PreOrderGovernmentCostFieldModel = require("./preOrder/preOrderGovernmentCostField.model");

//approval Work Flow
const ApprovalFlowModel = require("./approvalFlow/approvalFlow.model");
const ApprovalFlowPositionModel = require("./approvalFlow/approvalFlowPosition.model");

//file
const FileModel = require("./files.model");

/**
 * Initialize all models for a given sequelize instance
 * @param {Sequelize} sequelize - Sequelize instance
 * @returns {Object} Object containing all initialized models
 */
const initializeModels = (sequelize) => {
  // Initialize all models
  const models = {
    // Master Data
    Category: CategoryModel(sequelize),
    Company: CompanyModel(sequelize),
    Product: ProductModel(sequelize),
    ProductFields: ProductFieldsModel(sequelize),
    Customer: CustomerModel(sequelize),
    Division: DivisionModel(sequelize),
    Department: DepartmentModel(sequelize),
    Position: PositionModel(sequelize),
    Level: LevelModel(sequelize),
    MeetingRoom: MeetingRoomModel(sequelize),
    FlowProcess: FlowProcessModel(sequelize),
    ClauseTemplate: ClauseTemplateModel(sequelize),
    Clause: ClauseModel(sequelize),
    ClausePoint: ClausePointModel(sequelize),
    ClausePointSub: ClausePointSubModel(sequelize),
    ClausePointSubChild: ClausePointSubChildModel(sequelize),
    ClauseHeader: ClauseHeaderModel(sequelize),
    ClauseFooter: ClauseFooterModel(sequelize),
    User: UserModel(sequelize),
    Menu: MenuModel(sequelize),
    PositionMenu: PositionMenuModel(sequelize),
    ServiceCode: ServiceCodeModel(sequelize),
    GovernmentCost: GovernmentCostModel(sequelize),
    GovernmentCostFields: GovernmentCostFieldsModel(sequelize),
    Tax: TaxModel(sequelize),

    // Human Resource
    AttendanceDevice: AttendanceDeviceModel(sequelize),
    Employee: EmployeeModel(sequelize),
    EmployeeEmergencyContact: EmployeeEmergencyContactModel(sequelize),
    EmployeeAllowance: EmployeeAllowanceModel(sequelize),
    EmployeeFamilyMember: EmployeeFamilyMemberModel(sequelize),
    EmployeeEducation: EmployeeEducationModel(sequelize),
    AttendanceLog: AttendanceLogModel(sequelize),
    Attendance: AttendanceModel(sequelize),
    Holiday: HolidayModel(sequelize),
    WorkSchedule: WorkScheduleModel(sequelize),
    Evaluation: EvaluationModel(sequelize),
    LeaveRequest: LeaveRequestModel(sequelize),
    LeaveType: LeaveTypeModel(sequelize),
    LeaveRequestVerificationProgress: LeaveRequestVerificationProgressModel(sequelize),
    RecruitmentRequest: RecruitmentRequestModel(sequelize),
    RecruitmentRequestRevision: RecruitmentRequestRevisionModel(sequelize),
    RecruitmentCandidate: RecruitmentCandidateModel(sequelize),
    RecruitmentHrInterview: RecruitmentHrInterviewModel(sequelize),
    RecruitmentUserInterview: RecruitmentUserInterviewModel(sequelize),
    RecruitmentOffering: RecruitmentOfferingModel(sequelize),
    RecruitmentContract: RecruitmentContractModel(sequelize),
    RecruitmentVerificationProgress: RecruitmentVerificationProgressModel(sequelize),
    RecruitmentReportItem: RecruitmentReportItemModel(sequelize),
    RecruitmentReportTemplate: RecruitmentReportTemplateModel(sequelize),
    RecruitmentReportTemplatePosition: RecruitmentReportTemplatePositionModel(sequelize),
    RecruitmentPsychotest: RecruitmentPsychotestModel(sequelize),
    RecruitmentInterviewScore: RecruitmentInterviewScoreModel(sequelize),
    RecruitmentUserInterviewer: RecruitmentUserInterviewerModel(sequelize),

    // Service Pricing
    ServicePricing: ServicePricingModel(sequelize),
    ServicePricingVariant: ServicePricingVariantModel(sequelize),
    ProjectPlan: ProjectPlanModel(sequelize),
    ProjectPlanPoint: ProjectPlanPointModel(sequelize),
    ProjectPlanCost: ProjectPlanCostModel(sequelize),
    ServicePricingGovernmentCost: ServicePricingGovernmentCostModel(sequelize),
    ServicePricingGovernmentCostTable:
      ServicePricingGovernmentCostTableModel(sequelize),
    ServicePricingGovernmentCostField:
      ServicePricingGovernmentCostFieldModel(sequelize),

    //quotation
    Quotation: QuotationModel(sequelize),
    QuotationCategory: QuotationCategoryModel(sequelize),
    QuotationService: QuotationServiceModel(sequelize),
    QuotationServiceSupporting: QuotationServiceSportingModel(sequelize),
    QuotationProduct: QuotationProductModel(sequelize),
    QuotationProductTable: QuotationProductTableModel(sequelize),
    QuotationProductField: QuotationProductFieldModel(sequelize),
    QuotationPayment: QuotationPaymentModel(sequelize),
    QuotationPaymentList: QuotationPaymentListModel(sequelize),
    QuotationPaymentService: QuotationPaymentServiceModel(sequelize),
    QuotationVerificationProgress:
      QuotationVerificationProgressModel(sequelize),
    QuotationGovernmentCost: QuotationGovernmentCostModel(sequelize),
    QuotationGovernmentCostTable: QuotationGovernmentCostTableModel(sequelize),
    QuotationGovernmentCostField: QuotationGovernmentCostFieldModel(sequelize),

    //contract
    Contract: ContractModel(sequelize),
    ContractService: ContractServiceModel(sequelize),
    ContractVerificationProgress: ContractVerificationProgressModel(sequelize),
    ContractClause: ContractClauseModel(sequelize),
    ContractClauseHeader: ContractClauseHeaderModel(sequelize),
    ContractClauseFooter: ContractClauseFooterModel(sequelize),
    ContractClausePoint: ContractClausePointModel(sequelize),
    ContractClausePointSub: ContractClausePointSubModel(sequelize),
    ContractClausePointSubChild: ContractClausePointSubChildModel(sequelize),
    ContractClauseLog: ContractClauseLogModel(sequelize),
    ContractPayment: ContractPaymentModel(sequelize),
    ContractPaymentList: ContractPaymentListModel(sequelize),
    ContractPaymentService: ContractPaymentServiceModel(sequelize),
    ContractProjectPlan: ContractProjectPlanModel(sequelize),
    ContractProjectPlanPoint: ContractProjectPlanPointModel(sequelize),
    ContractProjectPlanCost: ContractProjectPlanCostModel(sequelize),

    //invoice
    Invoice: InvoiceModel(sequelize),
    InvoiceService: InvoiceServiceModel(sequelize),
    InvoiceVerificationProgress: InvoiceVerificationProgress(sequelize),
    IncomingInvoice: IncomingInvoiceModel(sequelize),
    InvoicePayment: InvoicePaymentModel(sequelize),
    InvoiceWithholdingTax: InvoiceWithholdingTaxModel(sequelize),
    InvoiceCancellation: InvoiceCancellationModel(sequelize),
    InvoicePaidCancellation: InvoicePaidCancellationModel(sequelize),
    CreditNote: CreditNoteModel(sequelize),
    CreditNoteAllocation: CreditNoteAllocationModel(sequelize),

    //debit note
    DebitNote: DebitNoteModel(sequelize),
    DebitNoteItem: DebitNoteItemModel(sequelize),
    IncomingDebitNote: IncomingDebitNoteModel(sequelize),
    DebitNoteVerificationProgress:
      DebitNoteVerificationProgressModel(sequelize),

    //payment request
    PaymentRequest: PaymentRequestModel(sequelize),
    PaymentRequestExpense: PaymentRequestExpenseModel(sequelize),
    PaymentRequestService: PaymentRequestServiceModel(sequelize),
    PaymentRequestVerificationProgress:
      PaymentRequestVerificationProgressModel(sequelize),

    PurchaseRequest: PurchaseRequestModel(sequelize),
    PurchaseRequestItem: PurchaseRequestItemModel(sequelize),
    PurchaseRequestVerificationProgress: PurchaseRequestVerificationProgressModel(sequelize),
    GaPurchaseOrder: GaPurchaseOrderModel(sequelize),
    GaPurchaseOrderItem: GaPurchaseOrderItemModel(sequelize),
    GaPurchaseOrderVerificationProgress: GaPurchaseOrderVerificationProgressModel(sequelize),
    GaPurchaseOrderItemReceipt: GaPurchaseOrderItemReceiptModel(sequelize),
    GaPurchaseOrderItemRealization: GaPurchaseOrderItemRealizationModel(sequelize),
    GaPurchaseOrderItemReceiptUnit: GaPurchaseOrderItemReceiptUnitModel(sequelize),

    //inventory
    Inventory: InventoryModel(sequelize),
    InventoryLocation: InventoryLocationModel(sequelize),
    MasterItem: MasterItemModel(sequelize),
    MaintenanceFacilityJob: MaintenanceFacilityJobModel(sequelize),
    InventoryMovement: InventoryMovementModel(sequelize),
    InventoryMovementVerificationProgress: InventoryMovementVerificationProgressModel(sequelize),
    InventoryHistory: InventoryHistoryModel(sequelize),
    InventoryRequest: InventoryRequestModel(sequelize),
    InventoryRequestUnit: InventoryRequestUnitModel(sequelize),
    InventoryRequestVerificationProgress: InventoryRequestVerificationProgressModel(sequelize),
    InventoryOpname: InventoryOpnameModel(sequelize),
    InventoryOpnameItem: InventoryOpnameItemModel(sequelize),
    InventoryOpnameItemDetail: InventoryOpnameItemDetailModel(sequelize),
    InventoryOpnameVerificationProgress: InventoryOpnameVerificationProgressModel(sequelize),

    //vendor
    Vendor: VendorModel(sequelize),
    VendorService: VendorServiceModel(sequelize),
    VendorItem: VendorItemModel(sequelize),
    VendorItemEdit: VendorItemEditModel(sequelize),
    VendorVerificationProgress: VendorVerificationProgressModel(sequelize),
    VendorEdit: VendorEditModel(sequelize),
    VendorServiceEdit: VendorServiceEditModel(sequelize),

    //preOrder
    PreOrder: PreOrderModel(sequelize),
    PreOrderCategory: PreOrderCategoryModel(sequelize),
    PreOrderService: PreOrderServiceModel(sequelize),
    PreOrderServiceSupporting: PreOrderServiceSupportingModel(sequelize),
    PreOrderProduct: PreOrderProductModel(sequelize),
    PreOrderProductTable: PreOrderProductTableModel(sequelize),
    PreOrderProductField: PreOrderProductFieldModel(sequelize),
    PreOrderPayment: PreOrderPaymentModel(sequelize),
    PreOrderPaymentList: PreOrderPaymentListModel(sequelize),
    PreOrderPaymentService: PreOrderPaymentServiceModel(sequelize),
    PreOrderVerificationProgress: PreOrderVerificationProgressModel(sequelize),
    PreOrderGovernmentCost: PreOrderGovernmentCostModel(sequelize),
    PreOrderGovernmentCostTable: PreOrderGovernmentCostTableModel(sequelize),
    PreOrderGovernmentCostField: PreOrderGovernmentCostFieldModel(sequelize),

    //approval Work Flow
    ApprovalFlow: ApprovalFlowModel(sequelize),
    ApprovalFlowPosition: ApprovalFlowPositionModel(sequelize),

    //file
    File: FileModel(sequelize),
  };

  // Setup associations for all models
  Object.keys(models).forEach((modelName) => {
    if (models[modelName].associate) {
      models[modelName].associate(models);
    }
  });

  return models;
};

// Initialize models for both databases
const models = {
  db1: initializeModels(db1),
  db2: initializeModels(db2),
};

/**
 * Sync all databases
 * @param {Object} options - Sequelize sync options
 */
const syncDatabases = async (options = { alter: true }) => {
  try {
    console.log("🔄 Starting database synchronization...");

    // Sync Database 1
    await db1.sync(options);
    console.log("✅ Database 1 (Primary) synced successfully");

    // Sync Database 2
    await db2.sync(options);
    console.log("✅ Database 2 (Secondary) synced successfully");

    console.log("✅ All databases synchronized successfully");
  } catch (error) {
    console.error("❌ Error syncing databases:", error.message);
    throw error;
  }
};

/**
 * Sync specific model by name
 * @param {string} modelName - Name of the model (e.g., 'Contract', 'User')
 * @param {string} dbTarget - Target database: 'db1', 'db2', or 'both' (default: 'both')
 * @param {Object} options - Sequelize sync options
 */
const syncModel = async (
  modelName,
  dbTarget = "both",
  options = { alter: true },
) => {
  try {
    console.log(`🔄 Syncing model: ${modelName}...`);

    if (dbTarget === "db1" || dbTarget === "both") {
      if (!models.db1[modelName])
        throw new Error(`Model "${modelName}" not found in db1`);
      await models.db1[modelName].sync(options);
      console.log(`✅ [DB1] Model "${modelName}" synced successfully`);
    }

    if (dbTarget === "db2" || dbTarget === "both") {
      if (!models.db2[modelName])
        throw new Error(`Model "${modelName}" not found in db2`);
      await models.db2[modelName].sync(options);
      console.log(`✅ [DB2] Model "${modelName}" synced successfully`);
    }
  } catch (error) {
    console.error(`❌ Error syncing model "${modelName}":`, error.message);
    throw error;
  }
};

/** Create procurement tables in foreign-key dependency order. Existing tables are left intact. */
const syncProcurementModels = async () => {
  const order = [
    "MasterItem",
    // Before the purchase request and GA PO items, whose id_inventory (maintenance
    // items, 2026-12-01) refers to it; inventories only need master items,
    // companies and locations.
    "InventoryLocation",
    "Inventory",
    // Before the items too: their id_maintenance_facility_job refers to it (2026-12-09).
    "MaintenanceFacilityJob",
    "PurchaseRequest",
    "GaPurchaseOrder",
    "PurchaseRequestItem",
    "PurchaseRequestVerificationProgress",
    "GaPurchaseOrderItem",
    "GaPurchaseOrderVerificationProgress",
    "GaPurchaseOrderItemReceipt",
    "GaPurchaseOrderItemRealization",
    "GaPurchaseOrderItemReceiptUnit",
    "InventoryRequest",
    "InventoryRequestUnit",
    "InventoryRequestVerificationProgress",
    "InventoryOpname",
    "InventoryOpnameItem",
    "InventoryOpnameItemDetail",
    "InventoryOpnameVerificationProgress",
    "InventoryMovement",
    "InventoryMovementVerificationProgress",
    "InventoryHistory",
  ];
  for (const modelName of order) {
    await models.db1[modelName].sync({ alter: false });
    await models.db2[modelName].sync({ alter: false });
  }
};

module.exports = {
  models,
  db1,
  db2,
  syncDatabases,
  syncModel,
  syncProcurementModels,
};
