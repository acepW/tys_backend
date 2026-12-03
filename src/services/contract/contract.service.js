const DualDatabaseService = require("../dualDatabase.service");
const companyService = require("../company.service");
const { syncChildRecords } = require("../../utils/transactionHelper");
const { models, db1, db2 } = require("../../models");
const { Op, fn, col } = require("sequelize");

class ContractService extends DualDatabaseService {
  constructor() {
    super("Contract");
  }

  // 🔥 Ambil seluruh riwayat versi (root + semua turunan) untuk sekumpulan contract sekaligus
  async _attachVersionHistory(rows, dbModels) {
    if (!rows || rows.length === 0) return rows;

    const plainRows = rows.map((r) => (r.toJSON ? r.toJSON() : r));

    // Resolve rootId tiap row: kalau id_root_contract null berarti dia sendiri root
    const rootIds = [
      ...new Set(plainRows.map((r) => r.id_root_contract || r.id)),
    ];

    // Ambil semua row (root + turunannya) dalam satu query
    const allChainVersions = await dbModels.Contract.findAll({
      where: {
        [Op.or]: [{ id: rootIds }, { id_root_contract: rootIds }],
      },
      attributes: [
        "id",
        "contract_no",
        "version",
        "is_active",
        "id_root_contract",
        "createdAt",
      ],
      order: [["version", "ASC"]],
      raw: true,
    });

    // Group by rootId
    const historyMap = {};
    for (const v of allChainVersions) {
      const key = v.id_root_contract || v.id;
      if (!historyMap[key]) historyMap[key] = [];
      historyMap[key].push(v);
    }

    // Tempel ke tiap row, exclude dirinya sendiri
    return plainRows.map((row) => {
      const rootId = row.id_root_contract || row.id;
      const history = historyMap[rootId] || [];
      row.derived_versions = history.filter((v) => v.id !== row.id);
      return row;
    });
  }

  /**
   * Get all contracts with relations
   * @param {Object} options - Query options
   * @param {Number} page - Page number for pagination
   * @param {Number} limit - Number of records per page
   * @param {Boolean} isDoubleDatabase
   * @param {Boolean} includeHistory - if true, returns all versions; if false, only latest/active version per chain
   * @returns {Array} Contracts with relations
   */
  async getAllWithRelations(
    options = {},
    page = null,
    limit = null,
    isDoubleDatabase = true,
    includeHistory = false,
  ) {
    const dbModels = isDoubleDatabase ? models.db1 : models.db2;

    const baseWhere = options.where || {};
    const whereClause = includeHistory
      ? baseWhere
      : { ...baseWhere, is_active: true };

    const queryOptions = {
      ...options,
      where: whereClause,
      include: [
        {
          model: dbModels.Quotation,
          as: "quotation",
          attributes: [
            "status",
            "quotation_no",
            "quotation_title_indo",
            "quotation_title_mandarin",
          ],
        },
        { model: dbModels.Company, as: "company" },
        { model: dbModels.Customer, as: "customer" },
        // ❌ derived_versions dihapus dari sini, akan diisi manual setelah query
        {
          model: dbModels.Contract,
          as: "previous_contract",
          attributes: ["id", "contract_no", "version", "is_active"],
        },
        {
          model: dbModels.Contract,
          as: "next_contract",
          attributes: ["id", "contract_no", "version", "is_active"],
        },
        { model: dbModels.PreOrder, as: "pre_orders" },
        {
          model: dbModels.ContractService,
          as: "services",
          separate: true,
          include: [
            {
              model: dbModels.QuotationService,
              as: "quotation_service",
            },
            {
              model: dbModels.ContractProjectPlan,
              as: "contract_project_plans",
              separate: true,
              order: [["plan_start_date", "ASC"]],
              include: [
                {
                  model: dbModels.ContractProjectPlanPoint,
                  as: "contract_project_plan_points",
                  include: [
                    {
                      model: dbModels.User,
                      as: "user",
                      attributes: ["id", "name", "email"],
                    },
                  ],
                },
                {
                  model: dbModels.ContractProjectPlanCost,
                  as: "contract_project_plan_costs",
                  include: [
                    {
                      model: dbModels.User,
                      as: "user",
                      attributes: ["id", "name", "email"],
                    },
                  ],
                },
                { model: dbModels.PaymentRequest, as: "payment_requests" },
                {
                  model: dbModels.User,
                  as: "user_started",
                  attributes: ["id", "name", "email"],
                },
                {
                  model: dbModels.User,
                  as: "user_stopped",
                  attributes: ["id", "name", "email"],
                },
              ],
            },
          ],
        },
        {
          model: dbModels.ContractClauseHeader,
          as: "clause_header",
          separate: true,
        },
        {
          model: dbModels.ContractClauseFooter,
          as: "clause_footer",
          separate: true,
        },
        {
          model: dbModels.ContractClause,
          as: "clauses",
          separate: true,
          include: [
            {
              model: dbModels.ContractClausePoint,
              as: "clause_point",
              separate: true,
              include: [
                {
                  model: dbModels.ContractClausePointSub,
                  as: "clause_point_sub",
                  include: [
                    {
                      model: dbModels.ContractClausePointSubChild,
                      as: "clause_point_sub_child",
                    },
                  ],
                },
                {
                  model: dbModels.ContractClauseLog,
                  as: "clause_logs",
                  attributes: [
                    "id",
                    "id_contract_clause_point",
                    "description_indo_before",
                    "description_mandarin_before",
                    "description_indo_after",
                    "description_mandarin_after",
                  ],
                  separate: true,
                },
              ],
            },
            {
              model: dbModels.ContractClauseLog,
              as: "clause_logs",
              attributes: [
                "id",
                "id_contract_clause",
                "description_indo_before",
                "description_mandarin_before",
                "description_indo_after",
                "description_mandarin_after",
              ],
              separate: true,
            },
          ],
        },
        {
          model: dbModels.ContractVerificationProgress,
          as: "verification_progress",
          separate: true,
          include: [
            {
              model: dbModels.User,
              as: "user",
              attributes: ["id", "name", "email"],
              include: [
                { model: dbModels.Department, as: "department" },
                { model: dbModels.Position, as: "position" },
              ],
            },
          ],
        },
        {
          model: dbModels.ContractPayment,
          as: "contract_payment",
          include: [
            {
              model: dbModels.ContractPaymentList,
              as: "contract_payment_list",
              include: [
                {
                  model: dbModels.ContractPaymentService,
                  as: "contract_payment_services",
                  include: [
                    {
                      model: dbModels.QuotationService,
                      as: "quotation_service",
                    },
                  ],
                },
              ],
            },
            {
              model: dbModels.Invoice,
              as: "invoices",
              attributes: ["id", "invoice_no"],
            },
          ],
        },
      ],
      order: includeHistory
        ? [
            ["id_root_contract", "ASC"],
            ["version", "DESC"],
          ]
        : [["createdAt", "DESC"]],
    };

    let result;
    if (!page || !limit) {
      const rows = await this.findAll(queryOptions, isDoubleDatabase);
      result = rows;
    } else {
      const offset = (page - 1) * limit;
      const { count, rows } = await this.findAndCountAll(
        { ...queryOptions, limit, offset },
        isDoubleDatabase,
      );
      result = { rows, count };
    }

    const rows = page && limit ? result.rows : result;
    const rowsWithHistory = await this._attachVersionHistory(rows, dbModels);

    if (!page || !limit) {
      return rowsWithHistory;
    }

    return {
      data: rowsWithHistory,
      pagination: {
        total_data: result.count,
        total_page: Math.ceil(result.count / limit),
        current_page: page,
        per_page: limit,
      },
    };
  }

  /**
   * Get contract by ID with relations (includes chain info)
   */
  async getById(id, options = {}, isDoubleDatabase = true) {
    const dbModels = isDoubleDatabase ? models.db1 : models.db2;

    // Load collection associations separately so sibling lists do not multiply
    // the rows returned by the main contract query.
    const separateCollections = new Set([
      "quotation_category",
      "flow_process",
      "pre_orders",
      "derived_versions",
      "services",
      "products",
      "tables",
      "fields",
      "invoice_services",
      "contract_project_plan_points",
      "contract_project_plan_costs",
      "payment_requests",
      "clause_header",
      "clause_footer",
      "clauses",
      "clause_point_sub",
      "clause_point_sub_child",
      "verification_progress",
      "contract_payment",
      "contract_payment_list",
      "contract_payment_services",
      "invoices",
    ]);

    const separateHasMany = (includes) => {
      for (const include of includes) {
        if (separateCollections.has(include.as)) include.separate = true;
        if (include.include) separateHasMany(include.include);
      }
    };

    const queryOptions = {
      ...options,
      include: [
        {
          model: dbModels.Quotation,
          as: "quotation",
          include: [
            {
              model: dbModels.QuotationCategory,
              as: "quotation_category",
              include: [
                {
                  model: dbModels.Category,
                  as: "category",
                  attributes: [
                    "id",
                    "category_name_indo",
                    "category_name_mandarin",
                    "foot_note",
                  ],
                  include: [
                    {
                      model: dbModels.FlowProcess,
                      as: "flow_process",
                      required: false,
                      where: { is_active: true },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          model: dbModels.Company,
          as: "company",
        },
        {
          model: dbModels.Customer,
          as: "customer",
        },
        {
          model: dbModels.PreOrder,
          as: "pre_orders",
        },
        // 🔥 Info ringkas semua versi sebelumnya
        {
          model: dbModels.Contract,
          as: "derived_versions",
          attributes: ["id", "contract_no", "version", "is_active"],
        },
        // 🔥 Chain info: versi sebelumnya & berikutnya
        {
          model: dbModels.Contract,
          as: "previous_contract",
          attributes: [
            "id",
            "contract_no",
            "version",
            "is_active",
            "createdAt",
          ],
        },
        {
          model: dbModels.Contract,
          as: "next_contract",
          attributes: [
            "id",
            "contract_no",
            "version",
            "is_active",
            "createdAt",
          ],
        },
        {
          model: dbModels.ContractService,
          as: "services",
          include: [
            {
              model: dbModels.QuotationService,
              as: "quotation_service",

              include: [
                {
                  model: dbModels.QuotationProduct,
                  as: "products",
                  include: [
                    {
                      model: dbModels.QuotationProductTable,
                      as: "tables",
                      include: [
                        {
                          model: dbModels.QuotationProductField,
                          as: "fields",
                        },
                      ],
                    },
                  ],
                },
                {
                  model: dbModels.InvoiceService,
                  as: "invoice_services",
                  include: [
                    {
                      model: dbModels.Invoice,
                      as: "invoice",
                    },
                  ],
                },
                {
                  model: dbModels.ServicePricing,
                  as: "service_pricing",
                  attributes: ["id", "processing_time"],
                },
              ],
            },
            {
              model: dbModels.ContractProjectPlan,
              as: "contract_project_plans",
              separate: true,
              order: [["plan_start_date", "ASC"]],
              include: [
                {
                  model: dbModels.ContractProjectPlanPoint,
                  as: "contract_project_plan_points",
                  include: [
                    {
                      model: dbModels.User,
                      as: "user",
                      attributes: ["id", "name", "email"],
                    },
                  ],
                },
                {
                  model: dbModels.ContractProjectPlanCost,
                  as: "contract_project_plan_costs",
                  include: [
                    {
                      model: dbModels.User,
                      as: "user",
                      attributes: ["id", "name", "email"],
                    },
                  ],
                },
                {
                  model: dbModels.PaymentRequest,
                  as: "payment_requests",
                },
                {
                  model: dbModels.User,
                  as: "user_started",
                  attributes: ["id", "name", "email"],
                },
                {
                  model: dbModels.User,
                  as: "user_stopped",
                  attributes: ["id", "name", "email"],
                },
              ],
            },
          ],
        },
        {
          model: dbModels.ContractClauseHeader,
          as: "clause_header",
        },
        {
          model: dbModels.ContractClauseFooter,
          as: "clause_footer",
        },
        {
          model: dbModels.ContractClause,
          as: "clauses",
          include: [
            {
              model: dbModels.ContractClausePoint,
              as: "clause_point",
              separate: true,
              include: [
                {
                  model: dbModels.ContractClauseLog,
                  as: "clause_logs",
                  attributes: [
                    "id",
                    "id_contract_clause_point",
                    "description_indo_before",
                    "description_mandarin_before",
                    "description_indo_after",
                    "description_mandarin_after",
                  ],
                  separate: true,
                },
                {
                  model: dbModels.ContractClausePointSub,
                  as: "clause_point_sub",
                  include: [
                    {
                      model: dbModels.ContractClausePointSubChild,
                      as: "clause_point_sub_child",
                    },
                  ],
                },
              ],
            },
            {
              model: dbModels.ContractClauseLog,
              as: "clause_logs",
              attributes: [
                "id",
                "id_contract_clause",
                "description_indo_before",
                "description_mandarin_before",
                "description_indo_after",
                "description_mandarin_after",
              ],
              separate: true,
            },
          ],
        },
        {
          model: dbModels.ContractVerificationProgress,
          as: "verification_progress",
          include: [
            {
              model: dbModels.User,
              as: "user",
              attributes: ["id", "name", "email"],
              include: [
                {
                  model: dbModels.Department,
                  as: "department",
                },
                {
                  model: dbModels.Position,
                  as: "position",
                },
              ],
            },
          ],
        },
        {
          model: dbModels.ContractPayment,
          as: "contract_payment",
          include: [
            {
              model: dbModels.ContractPaymentList,
              as: "contract_payment_list",
              include: [
                {
                  model: dbModels.ContractPaymentService,
                  as: "contract_payment_services",
                },
              ],
            },
            {
              model: dbModels.Invoice,
              as: "invoices",
              attributes: ["id", "invoice_no"],
            },
          ],
        },
      ],
    };

    separateHasMany(queryOptions.include);
    return await this.findById(id, queryOptions, isDoubleDatabase);
  }

  /**
   * Get full version history of a contract chain (all versions, oldest to newest)
   * Can be called with the ID of ANY version in the chain - always returns the full chain
   * @param {Number} id - Contract ID (any version in the chain)
   * @param {Boolean} isDoubleDatabase
   * @returns {Array} All contract versions in the chain, ordered by version ASC
   */
  async getHistory(id, isDoubleDatabase = true) {
    const dbModels = isDoubleDatabase ? models.db1 : models.db2;

    const contract = await dbModels.Contract.findByPk(id, {
      attributes: ["id", "id_root_contract"],
    });

    if (!contract) {
      throw new Error(`Contract with ID ${id} not found`);
    }

    const rootId = contract.id_root_contract || contract.id;

    const history = await dbModels.Contract.findAll({
      where: {
        [Op.or]: [{ id: rootId }, { id_root_contract: rootId }],
      },
      include: [
        {
          model: dbModels.Customer,
          as: "customer",
          attributes: ["id", "customer_name"],
        },
        {
          model: dbModels.Company,
          as: "company",
          attributes: ["id", "company_name"],
        },
      ],
      order: [["version", "ASC"]],
    });

    return history;
  }

  /**
   * Get no Contract
   * @param {Boolean} isDoubleDatabase
   * @returns {Object} Contract with relations
   */
  async getNoContract(isDoubleDatabase = true) {
    const dbModels = isDoubleDatabase ? models.db1 : models.db2;

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;

    function getRomanMonth(month) {
      const romans = [
        "I",
        "II",
        "III",
        "IV",
        "V",
        "VI",
        "VII",
        "VIII",
        "IX",
        "X",
        "XI",
        "XII",
      ];
      return romans[month - 1];
    }
    const bulanRomawi = getRomanMonth(month);

    // 🔥 1. Ambil SEMUA contract di bulan ini per company (tanpa filter is_active)
    //    Urutkan terbaru dulu supaya gampang ambil contract_no terakhir

    const startOfMonth = new Date(year, month - 1, 1);
    const startOfNextMonth = new Date(year, month, 1);
    const allContracts = await dbModels.Contract.findAll({
      attributes: ["id", "id_company", "contract_no", "createdAt"],
      where: {
        createdAt: {
          [Op.gte]: startOfMonth,
          [Op.lt]: startOfNextMonth,
        },
        is_active: true,
      },
      order: [
        ["id_company", "ASC"],
        ["id", "DESC"],
      ],
      raw: true,
    });

    // 🔥 2. Cari nomor urut TERBESAR per company (bukan cuma yang terakhir dibuat)
    //    Karena adendum kadang dibuat dari versi lama, createdAt terbaru belum tentu
    //    nomor urut terbesar. Jadi parse semua & ambil MAX per company.
    const maxNumberMap = {};
    for (const c of allContracts) {
      const match = c.contract_no?.match(/^(\d+)\//);
      if (!match) continue;
      const num = parseInt(match[1], 10);

      if (!maxNumberMap[c.id_company] || num > maxNumberMap[c.id_company]) {
        maxNumberMap[c.id_company] = num;
      }
    }

    // 🔥 3. Ambil data company
    const dataCompany = await companyService.findAll(
      { attributes: ["id", "company_name", "initial_company"] },
      isDoubleDatabase,
    );

    // 🔥 4. Merge + format nomor
    const result = dataCompany.map((company) => {
      const lastNumber = maxNumberMap[company.id] || 0;
      const nomorUrut = String(lastNumber + 1).padStart(3, "0");

      const initial = company.initial_company
        ? company.initial_company.toUpperCase()
        : "-";

      const noContract = `${nomorUrut}/KPJ/${initial}/${bulanRomawi}/${year}`;

      return {
        id_company: company.id,
        company_name: company.company_name,
        initial_company: initial,
        total: lastNumber,
        next_number: nomorUrut,
        no_contract: noContract,
      };
    });

    return result;
  }

  /**
   * Create contract with services, clauses, clause points, and clause logs
   * Supports replacement chaining: if replaceContractId is provided,
   * this new contract becomes the next version in that contract's chain,
   * and the old contract is deactivated atomically.
   *
   * @param {Object} contractData - Contract data
   * @param {Array} services - Contract services data
   * @param {Array} clause_header - Contract clause header data
   * @param {Array} clauses - Contract clauses data
   * @param {Array} payment_request_contract
   * @param {Number} id_user_create
   * @param {Boolean} isDoubleDatabase
   * @param {Number|null} replaceContractId - ID of contract being replaced (optional)
   * @param {Array} clause_footer - Contract clause footer data
   * @returns {Object} Created contract with all relations
   */
  async createWithRelations(
    contractData,
    services = [],
    clause_header = [],
    clauses = [],
    payment_request_contract = [],
    id_user_create,
    isDoubleDatabase = true,
    replaceContractId = null,
    clause_footer = [],
  ) {
    let transaction1 = null;
    let transaction2 = null;

    try {
      if (isDoubleDatabase) {
        transaction1 = await db1.transaction();
        transaction2 = await db2.transaction();

        console.log(
          `🔄 Creating Contract with all relations in both databases...`,
        );

        // 🔥 0. Resolve chain info if this is a replacement
        let chainData = {};
        let oldContract1 = null;

        if (replaceContractId) {
          oldContract1 = await models.db1.Contract.findByPk(replaceContractId, {
            transaction: transaction1,
          });

          if (!oldContract1) {
            throw new Error(
              `Contract to replace with ID ${replaceContractId} not found`,
            );
          }

          const rootId = oldContract1.id_root_contract || oldContract1.id;

          chainData = {
            id_previous_contract: oldContract1.id,
            id_root_contract: rootId,
            version: (oldContract1.version || 1) + 1,
            contract_adendum_no: `ADD-${oldContract1.version || 1}`,
            is_adendum: true,
          };

          console.log(
            `🔗 Replacement detected: old Contract ID ${oldContract1.id} -> new version ${chainData.version} (root: ${rootId})`,
          );
        }

        const finalContractData = { ...contractData, ...chainData };

        if (!chainData.is_adendum) {
          const checkNoContract = await models.db1.Contract.findOne({
            where: { contract_no: contractData.contract_no },
          });

          if (checkNoContract) {
            throw new Error(
              `Contract with number ${contractData.contract_no} already exists`,
            );
          }
        }

        // 1. Create Contract in DB1
        const contract1 = await this.Model1.create(finalContractData, {
          transaction: transaction1,
        });
        console.log(`✅ Created Contract in DB1 with ID: ${contract1.id}`);

        // 2. Create Contract in DB2 with same ID
        const contractDataWithId = { ...finalContractData, id: contract1.id };
        await this.Model2.create(contractDataWithId, {
          transaction: transaction2,
        });
        console.log(`✅ Created Contract in DB2 with ID: ${contract1.id}`);

        // 🔥 2b. Deactivate old contract (both DBs) if this is a replacement
        if (replaceContractId) {
          await models.db1.Contract.update(
            { is_active: false },
            { where: { id: replaceContractId }, transaction: transaction1 },
          );
          await models.db2.Contract.update(
            { is_active: false },
            { where: { id: replaceContractId }, transaction: transaction2 },
          );
          console.log(
            `✅ Deactivated old Contract ID: ${replaceContractId} in both databases`,
          );
        }

        // 3. Sync Contract Services
        const servicesData = services.map((service) => ({
          ...service,
          id_contract: contract1.id,
        }));

        const servicesResult = await syncChildRecords({
          Model1: models.db1.ContractService,
          Model2: models.db2.ContractService,
          foreignKey: "id_contract",
          parentId: contract1.id,
          newData: servicesData,
          transaction1,
          transaction2,
          isDoubleDatabase,
        });
        console.log(
          `✅ Synced ${servicesResult.created?.length || 0} Contract Services`,
        );

        // 4. Update QuotationService is_selected_contract = true
        for (const service of services) {
          if (service.id_quotation_service) {
            await models.db1.QuotationService.update(
              { is_selected_contract: true },
              {
                where: { id: service.id_quotation_service },
                transaction: transaction1,
              },
            );
            await models.db2.QuotationService.update(
              { is_selected_contract: true },
              {
                where: { id: service.id_quotation_service },
                transaction: transaction2,
              },
            );
          }
        }
        console.log(`✅ Updated QuotationService is_selected_contract to true`);

        // 5. Process Contract Clause header
        const clauseHeaderResult = [];
        for (const clauseHeaderData of clause_header) {
          const { ...clauseHeader } = clauseHeaderData;

          const clauseHeaderDataToCreate = {
            ...clauseHeader,
            id_contract: contract1.id,
          };
          const clauseHeader1 = await models.db1.ContractClauseHeader.create(
            clauseHeaderDataToCreate,
            {
              transaction: transaction1,
            },
          );
          await models.db2.ContractClauseHeader.create(
            { ...clauseHeaderDataToCreate, id: clauseHeader1.id },
            { transaction: transaction2 },
          );
          console.log(
            `✅ Created Contract Clause Header with ID: ${clauseHeader1.id}`,
          );

          clauseHeaderResult.push({
            clause_header: clauseHeader1.toJSON(),
          });
        }

        // 5b. Process Contract Clause Footer
        const clauseFooterResult = [];
        for (const clauseFooterData of clause_footer) {
          const { ...clauseFooter } = clauseFooterData;

          const clauseFooterDataToCreate = {
            ...clauseFooter,
            id_contract: contract1.id,
          };
          const clauseFooter1 = await models.db1.ContractClauseFooter.create(
            clauseFooterDataToCreate,
            {
              transaction: transaction1,
            },
          );
          await models.db2.ContractClauseFooter.create(
            { ...clauseFooterDataToCreate, id: clauseFooter1.id },
            { transaction: transaction2 },
          );
          console.log(
            `✅ Created Contract Clause Footer with ID: ${clauseFooter1.id}`,
          );

          clauseFooterResult.push({
            clause_footer: clauseFooter1.toJSON(),
          });
        }

        // 6. Process Contract Clauses
        const clausesResult = [];
        for (const clauseData of clauses) {
          const { clause_point = [], clause_logs = [], ...clause } = clauseData;

          const clauseDataToCreate = { ...clause, id_contract: contract1.id };
          const clause1 = await models.db1.ContractClause.create(
            clauseDataToCreate,
            {
              transaction: transaction1,
            },
          );
          await models.db2.ContractClause.create(
            { ...clauseDataToCreate, id: clause1.id },
            { transaction: transaction2 },
          );
          console.log(`✅ Created Contract Clause with ID: ${clause1.id}`);

          const clausePointsResult = [];
          for (const pointData of clause_point) {
            const {
              clause_logs: pointLogs = [],
              clause_point_sub: pointSub = [],
              ...point
            } = pointData;

            const pointDataToCreate = {
              ...point,
              id_contract_clause: clause1.id,
            };
            const point1 = await models.db1.ContractClausePoint.create(
              pointDataToCreate,
              {
                transaction: transaction1,
              },
            );
            await models.db2.ContractClausePoint.create(
              { ...pointDataToCreate, id: point1.id },
              { transaction: transaction2 },
            );
            console.log(`✅ Created Clause Point with ID: ${point1.id}`);

            const pointLogsData = pointLogs.map((log) => ({
              ...log,
              id_contract_clause_point: point1.id,
            }));
            const pointLogsResult = await syncChildRecords({
              Model1: models.db1.ContractClauseLog,
              Model2: models.db2.ContractClauseLog,
              foreignKey: "id_contract_clause_point",
              parentId: point1.id,
              newData: pointLogsData,
              transaction1,
              transaction2,
              isDoubleDatabase,
            });
            console.log(
              `✅ Synced ${
                pointLogsResult.created?.length || 0
              } Clause Logs for Point ${point1.id}`,
            );

            // 🔥 Process Clause Point Sub + nested Clause Point Sub Child
            const clausePointSubResult = [];
            for (const subData of pointSub) {
              const { clause_point_sub_child: subChild = [], ...sub } = subData;

              const subDataToCreate = {
                ...sub,
                id_contract_clause_point: point1.id,
              };
              const sub1 = await models.db1.ContractClausePointSub.create(
                subDataToCreate,
                { transaction: transaction1 },
              );
              await models.db2.ContractClausePointSub.create(
                { ...subDataToCreate, id: sub1.id },
                { transaction: transaction2 },
              );
              console.log(`✅ Created Clause Point Sub with ID: ${sub1.id}`);

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: sub1.id,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: models.db2.ContractClausePointSubChild,
                foreignKey: "id_contract_clause_point_sub",
                parentId: sub1.id,
                newData: subChildData,
                transaction1,
                transaction2,
                isDoubleDatabase,
              });
              console.log(
                `✅ Synced ${
                  subChildResult.created?.length || 0
                } Clause Point Sub Child for Sub ${sub1.id}`,
              );

              clausePointSubResult.push({
                clause_point_sub: sub1.toJSON(),
                clause_point_sub_child: subChildResult,
              });
            }

            clausePointsResult.push({
              clause_point: point1.toJSON(),
              clause_point_sub: clausePointSubResult,
              clause_logs: pointLogsResult,
            });
          }

          const clauseLogsData = clause_logs.map((log) => ({
            ...log,
            id_contract_clause: clause1.id,
          }));
          const clauseLogsResult = await syncChildRecords({
            Model1: models.db1.ContractClauseLog,
            Model2: models.db2.ContractClauseLog,
            foreignKey: "id_contract_clause",
            parentId: clause1.id,
            newData: clauseLogsData,
            transaction1,
            transaction2,
            isDoubleDatabase,
          });
          console.log(
            `✅ Synced ${
              clauseLogsResult.created?.length || 0
            } Clause-level Logs for Clause ${clause1.id}`,
          );

          clausesResult.push({
            clause: clause1.toJSON(),
            clause_points: clausePointsResult,
            clause_logs: clauseLogsResult,
          });
        }

        // 7. Process Contract Payments
        const paymentsResult = [];
        for (const paymentData of payment_request_contract) {
          const { contract_payment_list = [], ...payment } = paymentData;

          const paymentDataToCreate = { ...payment, id_contract: contract1.id };
          const payment1 = await models.db1.ContractPayment.create(
            paymentDataToCreate,
            {
              transaction: transaction1,
            },
          );
          await models.db2.ContractPayment.create(
            { ...paymentDataToCreate, id: payment1.id },
            { transaction: transaction2 },
          );
          console.log(`✅ Created ContractPayment with ID: ${payment1.id}`);

          const paymentListsResult = [];
          for (const listData of contract_payment_list) {
            const { id_quotation_service, ...paymentList } = listData;

            const listDataToCreate = {
              ...paymentList,
              id_contract_payment: payment1.id,
            };
            const list1 = await models.db1.ContractPaymentList.create(
              listDataToCreate,
              {
                transaction: transaction1,
              },
            );
            await models.db2.ContractPaymentList.create(
              { ...listDataToCreate, id: list1.id },
              { transaction: transaction2 },
            );
            console.log(`✅ Created ContractPaymentList with ID: ${list1.id}`);

            const paymentServiceData = {
              id_contract_payment: payment1.id,
              id_contract_payment_list: list1.id,
              id_quotation_service,
            };
            const service1 = await models.db1.ContractPaymentService.create(
              paymentServiceData,
              {
                transaction: transaction1,
              },
            );
            await models.db2.ContractPaymentService.create(
              { ...paymentServiceData, id: service1.id },
              { transaction: transaction2 },
            );
            console.log(
              `✅ Created ContractPaymentService with ID: ${service1.id}`,
            );

            paymentListsResult.push({
              payment_list: list1.toJSON(),
              payment_service: service1.toJSON(),
            });
          }

          paymentsResult.push({
            payment: payment1.toJSON(),
            payment_lists: paymentListsResult,
          });
        }

        // 8. Create initial ContractVerificationProgress
        const progressData = {
          id_contract: contract1.id,
          id_user: id_user_create,
          status: "created",
          note: replaceContractId
            ? `Contract created as replacement for Contract ID ${replaceContractId}`
            : "Contract created",
        };
        const progress1 = await models.db1.ContractVerificationProgress.create(
          progressData,
          {
            transaction: transaction1,
          },
        );
        await models.db2.ContractVerificationProgress.create(
          { ...progressData, id: progress1.id },
          { transaction: transaction2 },
        );
        console.log(
          `✅ Created ContractVerificationProgress with status "created"`,
        );

        await transaction1.commit();
        await transaction2.commit();
        console.log(`✅ Contract with all relations successfully created`);

        return {
          contract: contract1.toJSON(),
          services: servicesResult,
          clause_header: clauseHeaderResult,
          clause_footer: clauseFooterResult,
          clauses: clausesResult,
          payments: paymentsResult,
          verification_progress: progress1.toJSON(),
          replaced_contract_id: replaceContractId || null,
        };
      } else {
        // Single database (DB1 only)
        transaction1 = await db1.transaction();

        let chainData = {};
        if (replaceContractId) {
          const oldContract = await models.db1.Contract.findByPk(
            replaceContractId,
            { transaction: transaction1 },
          );

          if (!oldContract) {
            throw new Error(
              `Contract to replace with ID ${replaceContractId} not found`,
            );
          }

          const rootId = oldContract.id_root_contract || oldContract.id;

          chainData = {
            id_previous_contract: oldContract.id,
            id_root_contract: rootId,
            version: (oldContract.version || 1) + 1,
            contract_adendum_no: `ADD-${oldContract.version || 1}`,
            is_adendum: true,
          };

          console.log(
            `🔗 Replacement detected: old Contract ID ${oldContract.id} -> new version ${chainData.version} (root: ${rootId})`,
          );
        }

        const finalContractData = { ...contractData, ...chainData };

        const contract = await this.Model1.create(finalContractData, {
          transaction: transaction1,
        });

        if (replaceContractId) {
          await models.db1.Contract.update(
            { is_active: false },
            { where: { id: replaceContractId }, transaction: transaction1 },
          );
          console.log(
            `✅ Deactivated old Contract ID: ${replaceContractId} in DB1 only`,
          );
        }

        const servicesData = services.map((service) => ({
          ...service,
          id_contract: contract.id,
        }));
        const servicesResult = await syncChildRecords({
          Model1: models.db1.ContractService,
          Model2: null,
          foreignKey: "id_contract",
          parentId: contract.id,
          newData: servicesData,
          transaction1,
          transaction2: null,
          isDoubleDatabase: false,
        });

        for (const service of services) {
          if (service.id_quotation_service) {
            await models.db1.QuotationService.update(
              { is_selected_contract: true },
              {
                where: { id: service.id_quotation_service },
                transaction: transaction1,
              },
            );
          }
        }

        // 5. Process Contract Clause header
        const clauseHeaderResult = [];
        for (const clauseHeaderData of clause_header) {
          const { ...clauseHeader } = clauseHeaderData;

          const clauseHeaderDataToCreate = {
            ...clauseHeader,
            id_contract: contract.id,
          };
          const clauseHeader1 = await models.db1.ContractClauseHeader.create(
            clauseHeaderDataToCreate,
            {
              transaction: transaction1,
            },
          );
          console.log(
            `✅ Created Contract Clause Header with ID: ${clauseHeader1.id}`,
          );

          clauseHeaderResult.push({
            clause_header: clauseHeader1.toJSON(),
          });
        }

        // 5b. Process Contract Clause Footer
        const clauseFooterResult = [];
        for (const clauseFooterData of clause_footer) {
          const { ...clauseFooter } = clauseFooterData;

          const clauseFooterDataToCreate = {
            ...clauseFooter,
            id_contract: contract.id,
          };
          const clauseFooter1 = await models.db1.ContractClauseFooter.create(
            clauseFooterDataToCreate,
            {
              transaction: transaction1,
            },
          );
          console.log(
            `✅ Created Contract Clause Footer with ID: ${clauseFooter1.id}`,
          );

          clauseFooterResult.push({
            clause_footer: clauseFooter1.toJSON(),
          });
        }

        const clausesResult = [];
        for (const clauseData of clauses) {
          const { clause_point = [], clause_logs = [], ...clause } = clauseData;

          const clauseDataToCreate = { ...clause, id_contract: contract.id };
          const createdClause = await models.db1.ContractClause.create(
            clauseDataToCreate,
            {
              transaction: transaction1,
            },
          );

          const clausePointsResult = [];
          for (const pointData of clause_point) {
            const {
              clause_logs: pointLogs = [],
              clause_point_sub: pointSub = [],
              ...point
            } = pointData;

            const pointDataToCreate = {
              ...point,
              id_contract_clause: createdClause.id,
            };
            const createdPoint = await models.db1.ContractClausePoint.create(
              pointDataToCreate,
              {
                transaction: transaction1,
              },
            );

            const pointLogsData = pointLogs.map((log) => ({
              ...log,
              id_contract_clause: createdClause.id,
              id_contract_clause_point: createdPoint.id,
            }));
            const pointLogsResult = await syncChildRecords({
              Model1: models.db1.ContractClauseLog,
              Model2: null,
              foreignKey: "id_contract_clause_point",
              parentId: createdPoint.id,
              newData: pointLogsData,
              transaction1,
              transaction2: null,
              isDoubleDatabase: false,
            });

            // 🔥 Process Clause Point Sub + nested Clause Point Sub Child
            const clausePointSubResult = [];
            for (const subData of pointSub) {
              const { clause_point_sub_child: subChild = [], ...sub } = subData;

              const subDataToCreate = {
                ...sub,
                id_contract_clause_point: createdPoint.id,
              };
              const createdSub = await models.db1.ContractClausePointSub.create(
                subDataToCreate,
                { transaction: transaction1 },
              );
              console.log(
                `✅ Created Clause Point Sub with ID: ${createdSub.id}`,
              );

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: createdSub.id,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: null,
                foreignKey: "id_contract_clause_point_sub",
                parentId: createdSub.id,
                newData: subChildData,
                transaction1,
                transaction2: null,
                isDoubleDatabase: false,
              });
              console.log(
                `✅ Synced ${
                  subChildResult.created?.length || 0
                } Clause Point Sub Child for Sub ${createdSub.id}`,
              );

              clausePointSubResult.push({
                clause_point_sub: createdSub.toJSON(),
                clause_point_sub_child: subChildResult,
              });
            }

            clausePointsResult.push({
              clause_point: createdPoint.toJSON(),
              clause_point_sub: clausePointSubResult,
              clause_logs: pointLogsResult,
            });
          }

          const clauseLogsData = clause_logs.map((log) => ({
            ...log,
            id_contract_clause: createdClause.id,
            id_contract_clause_point: null,
          }));
          const clauseLogsResult = await syncChildRecords({
            Model1: models.db1.ContractClauseLog,
            Model2: null,
            foreignKey: "id_contract_clause",
            parentId: createdClause.id,
            newData: clauseLogsData,
            transaction1,
            transaction2: null,
            isDoubleDatabase: false,
          });

          clausesResult.push({
            clause: createdClause.toJSON(),
            clause_points: clausePointsResult,
            clause_logs: clauseLogsResult,
          });
        }

        const paymentsResult = [];
        for (const paymentData of payment_request_contract) {
          const { contract_payment_list = [], ...payment } = paymentData;

          const paymentDataToCreate = { ...payment, id_contract: contract.id };
          const createdPayment = await models.db1.ContractPayment.create(
            paymentDataToCreate,
            {
              transaction: transaction1,
            },
          );
          console.log(
            `✅ Created ContractPayment with ID: ${createdPayment.id}`,
          );

          const paymentListsResult = [];
          for (const listData of contract_payment_list) {
            const { id_quotation_service, ...paymentList } = listData;

            const listDataToCreate = {
              ...paymentList,
              id_contract_payment: createdPayment.id,
            };
            const createdList = await models.db1.ContractPaymentList.create(
              listDataToCreate,
              {
                transaction: transaction1,
              },
            );
            console.log(
              `✅ Created ContractPaymentList with ID: ${createdList.id}`,
            );

            const paymentServiceData = {
              id_contract_payment: createdPayment.id,
              id_contract_payment_list: createdList.id,
              id_quotation_service,
            };
            const createdService =
              await models.db1.ContractPaymentService.create(
                paymentServiceData,
                {
                  transaction: transaction1,
                },
              );
            console.log(
              `✅ Created ContractPaymentService with ID: ${createdService.id}`,
            );

            paymentListsResult.push({
              payment_list: createdList.toJSON(),
              payment_service: createdService.toJSON(),
            });
          }

          paymentsResult.push({
            payment: createdPayment.toJSON(),
            payment_lists: paymentListsResult,
          });
        }

        const progressData = {
          id_contract: contract.id,
          id_user: id_user_create,
          status: "created",
          note: replaceContractId
            ? `Contract created as replacement for Contract ID ${replaceContractId}`
            : "Contract created",
        };
        const progress = await models.db1.ContractVerificationProgress.create(
          progressData,
          {
            transaction: transaction1,
          },
        );

        await transaction1.commit();
        console.log(`✅ Contract created in DB1 only`);

        return {
          contract: contract.toJSON(),
          services: servicesResult,
          clause_header: clauseHeaderResult,
          clause_footer: clauseFooterResult,
          clauses: clausesResult,
          payments: paymentsResult,
          verification_progress: progress.toJSON(),
          replaced_contract_id: replaceContractId || null,
        };
      }
    } catch (error) {
      console.error(`❌ Error creating Contract:`, error.message);
      if (transaction1) await transaction1.rollback();
      if (transaction2) await transaction2.rollback();
      throw new Error(`Failed to create Contract: ${error.message}`);
    }
  }

  /**
   * Update contract with services, clause headers, clause footers, clauses, clause points,
   * clause point subs, clause point sub children, and clause logs
   * @param {Number} id - Contract ID
   * @param {Object} contractData - Contract data to update
   * @param {Array} services - Contract services data
   * @param {Array} clause_header - Contract clause headers data
   * @param {Array} clauses - Contract clauses data
   * @param {Boolean} isDoubleDatabase
   * @param {Array} clause_footer - Contract clause footers data
   * @returns {Object} Updated contract with all relations
   */
  async updateWithRelations(
    id,
    contractData,
    services = [],
    clause_header = [],
    clauses = [],
    isDoubleDatabase = true,
    clause_footer = [],
  ) {
    let transaction1 = null;
    let transaction2 = null;

    try {
      if (isDoubleDatabase) {
        transaction1 = await db1.transaction();
        transaction2 = await db2.transaction();

        console.log(`🔄 Updating Contract ID ${id} with all relations...`);

        // 1. Update Contract in both databases
        const [updatedRows1] = await this.Model1.update(contractData, {
          where: { id },
          transaction: transaction1,
        });

        const [updatedRows2] = await this.Model2.update(contractData, {
          where: { id },
          transaction: transaction2,
        });

        if (updatedRows1 === 0 && updatedRows2 === 0) {
          throw new Error(`Contract with ID ${id} not found`);
        }

        console.log(`✅ Updated Contract in both databases`);

        // 2. Sync Contract Services
        const servicesData = services.map((service) => ({
          ...service,
          id_contract: id,
        }));

        const servicesResult = await syncChildRecords({
          Model1: models.db1.ContractService,
          Model2: models.db2.ContractService,
          foreignKey: "id_contract",
          parentId: id,
          newData: servicesData,
          transaction1,
          transaction2,
          isDoubleDatabase,
        });

        console.log(`✅ Synced Contract Services`);

        // Update QuotationService for new services
        for (const service of services) {
          if (service.id_quotation_service && !service.id) {
            // Only for new services
            await models.db1.QuotationService.update(
              { is_selected_contract: true },
              {
                where: { id: service.id_quotation_service },
                transaction: transaction1,
              },
            );
            await models.db2.QuotationService.update(
              { is_selected_contract: true },
              {
                where: { id: service.id_quotation_service },
                transaction: transaction2,
              },
            );
          }
        }

        // 3. Sync Contract Clause Headers (flat, no children)
        const clauseHeaderData = clause_header.map((header) => {
          const { id: _hid, ...cleanHeader } = header;
          return { ...header, id_contract: id };
        });

        const clauseHeaderResult = await syncChildRecords({
          Model1: models.db1.ContractClauseHeader,
          Model2: models.db2.ContractClauseHeader,
          foreignKey: "id_contract",
          parentId: id,
          newData: clauseHeaderData,
          transaction1,
          transaction2,
          isDoubleDatabase,
        });

        console.log(`✅ Synced Contract Clause Headers`);

        // 3b. Sync Contract Clause Footers (flat, no children)
        const clauseFooterData = clause_footer.map((footer) => {
          const { id: _fid, ...cleanFooter } = footer;
          return { ...footer, id_contract: id };
        });

        const clauseFooterResult = await syncChildRecords({
          Model1: models.db1.ContractClauseFooter,
          Model2: models.db2.ContractClauseFooter,
          foreignKey: "id_contract",
          parentId: id,
          newData: clauseFooterData,
          transaction1,
          transaction2,
          isDoubleDatabase,
        });

        console.log(`✅ Synced Contract Clause Footers`);

        // 4. Process Contract Clauses (Create/Update/Delete)
        const clausesResult = [];

        // Get existing clause IDs
        const existingClauses = await models.db1.ContractClause.findAll({
          where: { id_contract: id },
          attributes: ["id"],
          transaction: transaction1,
        });
        const existingClauseIds = existingClauses.map((c) => c.id);

        // Separate clauses into create, update
        const clausesToCreate = clauses.filter((c) => !c.id);
        const clausesToUpdate = clauses.filter((c) => c.id);
        const clauseIdsToKeep = clausesToUpdate.map((c) => c.id);

        // Delete clauses that are not in the new data
        const clauseIdsToDelete = existingClauseIds.filter(
          (id) => !clauseIdsToKeep.includes(id),
        );

        for (const clauseId of clauseIdsToDelete) {
          // Delete clause point subs first (and their children)
          const pointsToDelete = await models.db1.ContractClausePoint.findAll({
            where: { id_contract_clause: clauseId },
            attributes: ["id"],
            transaction: transaction1,
          });
          const pointIdsForClause = pointsToDelete.map((p) => p.id);

          if (pointIdsForClause.length > 0) {
            const subsToDelete =
              await models.db1.ContractClausePointSub.findAll({
                where: { id_contract_clause_point: pointIdsForClause },
                attributes: ["id"],
                transaction: transaction1,
              });
            const subIdsForClause = subsToDelete.map((s) => s.id);

            if (subIdsForClause.length > 0) {
              await models.db1.ContractClausePointSubChild.destroy({
                where: { id_contract_clause_point_sub: subIdsForClause },
                transaction: transaction1,
              });
              await models.db2.ContractClausePointSubChild.destroy({
                where: { id_contract_clause_point_sub: subIdsForClause },
                transaction: transaction2,
              });
            }

            await models.db1.ContractClausePointSub.destroy({
              where: { id_contract_clause_point: pointIdsForClause },
              transaction: transaction1,
            });
            await models.db2.ContractClausePointSub.destroy({
              where: { id_contract_clause_point: pointIdsForClause },
              transaction: transaction2,
            });
          }

          // Delete clause logs
          await models.db1.ContractClauseLog.destroy({
            where: { id_contract_clause: clauseId },
            transaction: transaction1,
          });
          await models.db2.ContractClauseLog.destroy({
            where: { id_contract_clause: clauseId },
            transaction: transaction2,
          });

          // Delete clause points
          await models.db1.ContractClausePoint.destroy({
            where: { id_contract_clause: clauseId },
            transaction: transaction1,
          });
          await models.db2.ContractClausePoint.destroy({
            where: { id_contract_clause: clauseId },
            transaction: transaction2,
          });

          // Delete clause
          await models.db1.ContractClause.destroy({
            where: { id: clauseId },
            transaction: transaction1,
          });
          await models.db2.ContractClause.destroy({
            where: { id: clauseId },
            transaction: transaction2,
          });

          console.log(`🗑️ Deleted Clause ID: ${clauseId}`);
        }

        // Create new clauses
        for (const clauseData of clausesToCreate) {
          const { clause_point = [], clause_logs = [], ...clause } = clauseData;

          const clauseDataToCreate = {
            ...clause,
            id_contract: id,
          };

          const clause1 = await models.db1.ContractClause.create(
            clauseDataToCreate,
            { transaction: transaction1 },
          );

          const clauseDataWithId = {
            ...clauseDataToCreate,
            id: clause1.id,
          };
          await models.db2.ContractClause.create(clauseDataWithId, {
            transaction: transaction2,
          });

          console.log(`✅ Created new Clause with ID: ${clause1.id}`);

          // Process Clause Points with their own clause_logs and clause_point_sub
          const clausePointsResult = [];
          for (const pointData of clause_point) {
            const {
              clause_logs: pointLogs = [],
              clause_point_sub: pointSub = [],
              ...point
            } = pointData;

            const pointDataToCreate = {
              ...point,
              id_contract_clause: clause1.id,
            };

            const point1 = await models.db1.ContractClausePoint.create(
              pointDataToCreate,
              { transaction: transaction1 },
            );

            const pointDataWithId = {
              ...pointDataToCreate,
              id: point1.id,
            };
            await models.db2.ContractClausePoint.create(pointDataWithId, {
              transaction: transaction2,
            });

            // Sync Clause Logs for this Clause Point
            const pointLogsData = pointLogs.map((log) => ({
              ...log,
              id_contract_clause: clause1.id,
              id_contract_clause_point: point1.id,
            }));

            const pointLogsResult = await syncChildRecords({
              Model1: models.db1.ContractClauseLog,
              Model2: models.db2.ContractClauseLog,
              foreignKey: "id_contract_clause_point",
              parentId: point1.id,
              newData: pointLogsData,
              transaction1,
              transaction2,
              isDoubleDatabase,
            });

            // 🔥 Process Clause Point Sub (all new) + nested Clause Point Sub Child
            const clausePointSubResult = [];
            for (const subData of pointSub) {
              const { clause_point_sub_child: subChild = [], ...sub } = subData;

              const subDataToCreate = {
                ...sub,
                id_contract_clause_point: point1.id,
              };
              const sub1 = await models.db1.ContractClausePointSub.create(
                subDataToCreate,
                { transaction: transaction1 },
              );
              await models.db2.ContractClausePointSub.create(
                { ...subDataToCreate, id: sub1.id },
                { transaction: transaction2 },
              );

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: sub1.id,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: models.db2.ContractClausePointSubChild,
                foreignKey: "id_contract_clause_point_sub",
                parentId: sub1.id,
                newData: subChildData,
                transaction1,
                transaction2,
                isDoubleDatabase,
              });

              clausePointSubResult.push({
                clause_point_sub: sub1.toJSON(),
                clause_point_sub_child: subChildResult,
              });
            }

            clausePointsResult.push({
              clause_point: point1.toJSON(),
              clause_point_sub: clausePointSubResult,
              clause_logs: pointLogsResult,
            });
          }

          // Sync Clause Logs for the Clause itself
          const clauseLogsData = clause_logs.map((log) => ({
            ...log,
            id_contract_clause: clause1.id,
            id_contract_clause_point: null,
          }));

          const clauseLogsResult = await syncChildRecords({
            Model1: models.db1.ContractClauseLog,
            Model2: models.db2.ContractClauseLog,
            foreignKey: "id_contract_clause",
            parentId: clause1.id,
            newData: clauseLogsData,
            transaction1,
            transaction2,
            isDoubleDatabase,
          });

          clausesResult.push({
            clause: clause1.toJSON(),
            clause_points: clausePointsResult,
            clause_logs: clauseLogsResult,
          });
        }

        // Update existing clauses
        for (const clauseData of clausesToUpdate) {
          const {
            id: clauseId,
            clause_point = [],
            clause_logs = [],
            ...clause
          } = clauseData;

          await models.db1.ContractClause.update(clause, {
            where: { id: clauseId },
            transaction: transaction1,
          });

          await models.db2.ContractClause.update(clause, {
            where: { id: clauseId },
            transaction: transaction2,
          });

          console.log(`✅ Updated Clause ID: ${clauseId}`);

          // Get existing clause points for this clause
          const existingPoints = await models.db1.ContractClausePoint.findAll({
            where: { id_contract_clause: clauseId },
            attributes: ["id"],
            transaction: transaction1,
          });
          const existingPointIds = existingPoints.map((p) => p.id);

          // Separate points into create, update
          const pointsToCreate = clause_point.filter((p) => !p.id);
          const pointsToUpdate = clause_point.filter((p) => p.id);
          const pointIdsToKeep = pointsToUpdate.map((p) => p.id);

          // Delete points that are not in the new data
          const pointIdsToDelete = existingPointIds.filter(
            (id) => !pointIdsToKeep.includes(id),
          );

          for (const pointId of pointIdsToDelete) {
            // Delete clause point subs (and their children) for this point first
            const subsToDelete =
              await models.db1.ContractClausePointSub.findAll({
                where: { id_contract_clause_point: pointId },
                attributes: ["id"],
                transaction: transaction1,
              });
            const subIdsForPoint = subsToDelete.map((s) => s.id);

            if (subIdsForPoint.length > 0) {
              await models.db1.ContractClausePointSubChild.destroy({
                where: { id_contract_clause_point_sub: subIdsForPoint },
                transaction: transaction1,
              });
              await models.db2.ContractClausePointSubChild.destroy({
                where: { id_contract_clause_point_sub: subIdsForPoint },
                transaction: transaction2,
              });
            }

            await models.db1.ContractClausePointSub.destroy({
              where: { id_contract_clause_point: pointId },
              transaction: transaction1,
            });
            await models.db2.ContractClausePointSub.destroy({
              where: { id_contract_clause_point: pointId },
              transaction: transaction2,
            });

            // Delete clause logs for this point
            await models.db1.ContractClauseLog.destroy({
              where: { id_contract_clause_point: pointId },
              transaction: transaction1,
            });
            await models.db2.ContractClauseLog.destroy({
              where: { id_contract_clause_point: pointId },
              transaction: transaction2,
            });

            // Delete clause point
            await models.db1.ContractClausePoint.destroy({
              where: { id: pointId },
              transaction: transaction1,
            });
            await models.db2.ContractClausePoint.destroy({
              where: { id: pointId },
              transaction: transaction2,
            });

            console.log(`🗑️ Deleted Clause Point ID: ${pointId}`);
          }

          const clausePointsResult = [];

          // Create new clause points
          for (const pointData of pointsToCreate) {
            const {
              clause_logs: pointLogs = [],
              clause_point_sub: pointSub = [],
              ...point
            } = pointData;

            const pointDataToCreate = {
              ...point,
              id_contract_clause: clauseId,
            };

            const point1 = await models.db1.ContractClausePoint.create(
              pointDataToCreate,
              { transaction: transaction1 },
            );

            const pointDataWithId = {
              ...pointDataToCreate,
              id: point1.id,
            };
            await models.db2.ContractClausePoint.create(pointDataWithId, {
              transaction: transaction2,
            });

            // Sync Clause Logs for this new Clause Point
            const pointLogsData = pointLogs.map((log) => ({
              ...log,
              id_contract_clause: clauseId,
              id_contract_clause_point: point1.id,
            }));

            const pointLogsResult = await syncChildRecords({
              Model1: models.db1.ContractClauseLog,
              Model2: models.db2.ContractClauseLog,
              foreignKey: "id_contract_clause_point",
              parentId: point1.id,
              newData: pointLogsData,
              transaction1,
              transaction2,
              isDoubleDatabase,
            });

            // 🔥 Process Clause Point Sub (all new) + nested Clause Point Sub Child
            const clausePointSubResult = [];
            for (const subData of pointSub) {
              const { clause_point_sub_child: subChild = [], ...sub } = subData;

              const subDataToCreate = {
                ...sub,
                id_contract_clause_point: point1.id,
              };
              const sub1 = await models.db1.ContractClausePointSub.create(
                subDataToCreate,
                { transaction: transaction1 },
              );
              await models.db2.ContractClausePointSub.create(
                { ...subDataToCreate, id: sub1.id },
                { transaction: transaction2 },
              );

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: sub1.id,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: models.db2.ContractClausePointSubChild,
                foreignKey: "id_contract_clause_point_sub",
                parentId: sub1.id,
                newData: subChildData,
                transaction1,
                transaction2,
                isDoubleDatabase,
              });

              clausePointSubResult.push({
                clause_point_sub: sub1.toJSON(),
                clause_point_sub_child: subChildResult,
              });
            }

            clausePointsResult.push({
              clause_point: point1.toJSON(),
              clause_point_sub: clausePointSubResult,
              clause_logs: pointLogsResult,
            });
          }

          // Update existing clause points
          for (const pointData of pointsToUpdate) {
            const {
              id: pointId,
              clause_logs: pointLogs = [],
              clause_point_sub: pointSub = [],
              ...point
            } = pointData;

            await models.db1.ContractClausePoint.update(point, {
              where: { id: pointId },
              transaction: transaction1,
            });

            await models.db2.ContractClausePoint.update(point, {
              where: { id: pointId },
              transaction: transaction2,
            });

            // Sync Clause Logs for this Clause Point
            const pointLogsData = pointLogs.map((log) => ({
              ...log,
              id_contract_clause: clauseId,
              id_contract_clause_point: pointId,
            }));

            const pointLogsResult = await syncChildRecords({
              Model1: models.db1.ContractClauseLog,
              Model2: models.db2.ContractClauseLog,
              foreignKey: "id_contract_clause_point",
              parentId: pointId,
              newData: pointLogsData,
              transaction1,
              transaction2,
              isDoubleDatabase,
            });

            // 🔥 Process Clause Point Sub CRUD (create/update/delete) + nested Child
            const existingSubs =
              await models.db1.ContractClausePointSub.findAll({
                where: { id_contract_clause_point: pointId },
                attributes: ["id"],
                transaction: transaction1,
              });
            const existingSubIds = existingSubs.map((s) => s.id);

            const subsToCreate = pointSub.filter((s) => !s.id);
            const subsToUpdate = pointSub.filter((s) => s.id);
            const subIdsToKeep = subsToUpdate.map((s) => s.id);
            const subIdsToDelete = existingSubIds.filter(
              (sid) => !subIdsToKeep.includes(sid),
            );

            for (const subId of subIdsToDelete) {
              await models.db1.ContractClausePointSubChild.destroy({
                where: { id_contract_clause_point_sub: subId },
                transaction: transaction1,
              });
              await models.db2.ContractClausePointSubChild.destroy({
                where: { id_contract_clause_point_sub: subId },
                transaction: transaction2,
              });
              await models.db1.ContractClausePointSub.destroy({
                where: { id: subId },
                transaction: transaction1,
              });
              await models.db2.ContractClausePointSub.destroy({
                where: { id: subId },
                transaction: transaction2,
              });
              console.log(`🗑️ Deleted Clause Point Sub ID: ${subId}`);
            }

            const clausePointSubResult = [];

            for (const subData of subsToCreate) {
              const { clause_point_sub_child: subChild = [], ...sub } = subData;

              const subDataToCreate = {
                ...sub,
                id_contract_clause_point: pointId,
              };
              const sub1 = await models.db1.ContractClausePointSub.create(
                subDataToCreate,
                { transaction: transaction1 },
              );
              await models.db2.ContractClausePointSub.create(
                { ...subDataToCreate, id: sub1.id },
                { transaction: transaction2 },
              );

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: sub1.id,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: models.db2.ContractClausePointSubChild,
                foreignKey: "id_contract_clause_point_sub",
                parentId: sub1.id,
                newData: subChildData,
                transaction1,
                transaction2,
                isDoubleDatabase,
              });

              clausePointSubResult.push({
                clause_point_sub: sub1.toJSON(),
                clause_point_sub_child: subChildResult,
              });
            }

            for (const subData of subsToUpdate) {
              const {
                id: subId,
                clause_point_sub_child: subChild = [],
                ...sub
              } = subData;

              await models.db1.ContractClausePointSub.update(sub, {
                where: { id: subId },
                transaction: transaction1,
              });
              await models.db2.ContractClausePointSub.update(sub, {
                where: { id: subId },
                transaction: transaction2,
              });

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: subId,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: models.db2.ContractClausePointSubChild,
                foreignKey: "id_contract_clause_point_sub",
                parentId: subId,
                newData: subChildData,
                transaction1,
                transaction2,
                isDoubleDatabase,
              });

              clausePointSubResult.push({
                id: subId,
                clause_point_sub_child: subChildResult,
              });
            }

            clausePointsResult.push({
              id: pointId,
              clause_point_sub: clausePointSubResult,
              clause_logs: pointLogsResult,
            });
          }

          // Sync Clause-level Logs (not tied to any clause_point)
          const clauseLogsData = clause_logs.map((log) => ({
            ...log,
            id_contract_clause: clauseId,
            id_contract_clause_point: null,
          }));

          const clauseLogsResult = await syncChildRecords({
            Model1: models.db1.ContractClauseLog,
            Model2: models.db2.ContractClauseLog,
            foreignKey: "id_contract_clause",
            parentId: clauseId,
            newData: clauseLogsData.filter(
              (log) => log.id_contract_clause_point === null,
            ),
            transaction1,
            transaction2,
            isDoubleDatabase,
          });

          clausesResult.push({
            id: clauseId,
            clause_points: clausePointsResult,
            clause_logs: clauseLogsResult,
          });
        }

        // Commit both transactions
        await transaction1.commit();
        await transaction2.commit();
        console.log(`✅ Contract with all relations successfully updated`);

        // Get updated contract
        const updated = await this.getById(id, {}, isDoubleDatabase);

        return updated;
      } else {
        // Single database (DB1 only)
        transaction1 = await db1.transaction();

        const [updatedRows] = await this.Model1.update(contractData, {
          where: { id },
          transaction: transaction1,
        });

        if (updatedRows === 0) {
          throw new Error(`Contract with ID ${id} not found`);
        }

        // Sync Contract Services
        const servicesData = services.map((service) => ({
          ...service,
          id_contract: id,
        }));

        const servicesResult = await syncChildRecords({
          Model1: models.db1.ContractService,
          Model2: null,
          foreignKey: "id_contract",
          parentId: id,
          newData: servicesData,
          transaction1,
          transaction2: null,
          isDoubleDatabase: false,
        });

        // Update QuotationService for new services
        for (const service of services) {
          if (service.id_quotation_service && !service.id) {
            await models.db1.QuotationService.update(
              { is_selected_contract: true },
              {
                where: { id: service.id_quotation_service },
                transaction: transaction1,
              },
            );
          }
        }

        // Sync Contract Clause Headers (flat, no children)
        const clauseHeaderData = clause_header.map((header) => ({
          ...header,
          id_contract: id,
        }));

        const clauseHeaderResult = await syncChildRecords({
          Model1: models.db1.ContractClauseHeader,
          Model2: null,
          foreignKey: "id_contract",
          parentId: id,
          newData: clauseHeaderData,
          transaction1,
          transaction2: null,
          isDoubleDatabase: false,
        });

        // Sync Contract Clause Footers (flat, no children)
        const clauseFooterData = clause_footer.map((footer) => ({
          ...footer,
          id_contract: id,
        }));

        const clauseFooterResult = await syncChildRecords({
          Model1: models.db1.ContractClauseFooter,
          Model2: null,
          foreignKey: "id_contract",
          parentId: id,
          newData: clauseFooterData,
          transaction1,
          transaction2: null,
          isDoubleDatabase: false,
        });

        // Process Contract Clauses
        const clausesResult = [];

        const existingClauses = await models.db1.ContractClause.findAll({
          where: { id_contract: id },
          attributes: ["id"],
          transaction: transaction1,
        });
        const existingClauseIds = existingClauses.map((c) => c.id);

        const clausesToCreate = clauses.filter((c) => !c.id);
        const clausesToUpdate = clauses.filter((c) => c.id);
        const clauseIdsToKeep = clausesToUpdate.map((c) => c.id);

        const clauseIdsToDelete = existingClauseIds.filter(
          (id) => !clauseIdsToKeep.includes(id),
        );

        for (const clauseId of clauseIdsToDelete) {
          const pointsToDelete = await models.db1.ContractClausePoint.findAll({
            where: { id_contract_clause: clauseId },
            attributes: ["id"],
            transaction: transaction1,
          });
          const pointIdsForClause = pointsToDelete.map((p) => p.id);

          if (pointIdsForClause.length > 0) {
            const subsToDelete =
              await models.db1.ContractClausePointSub.findAll({
                where: { id_contract_clause_point: pointIdsForClause },
                attributes: ["id"],
                transaction: transaction1,
              });
            const subIdsForClause = subsToDelete.map((s) => s.id);

            if (subIdsForClause.length > 0) {
              await models.db1.ContractClausePointSubChild.destroy({
                where: { id_contract_clause_point_sub: subIdsForClause },
                transaction: transaction1,
              });
            }

            await models.db1.ContractClausePointSub.destroy({
              where: { id_contract_clause_point: pointIdsForClause },
              transaction: transaction1,
            });
          }

          await models.db1.ContractClauseLog.destroy({
            where: { id_contract_clause: clauseId },
            transaction: transaction1,
          });

          await models.db1.ContractClausePoint.destroy({
            where: { id_contract_clause: clauseId },
            transaction: transaction1,
          });

          await models.db1.ContractClause.destroy({
            where: { id: clauseId },
            transaction: transaction1,
          });
        }

        // Create new clauses
        for (const clauseData of clausesToCreate) {
          const { clause_point = [], clause_logs = [], ...clause } = clauseData;

          const clauseDataToCreate = {
            ...clause,
            id_contract: id,
          };

          const createdClause = await models.db1.ContractClause.create(
            clauseDataToCreate,
            { transaction: transaction1 },
          );

          // Process Clause Points with their own clause_logs and clause_point_sub
          const clausePointsResult = [];
          for (const pointData of clause_point) {
            const {
              clause_logs: pointLogs = [],
              clause_point_sub: pointSub = [],
              ...point
            } = pointData;

            const pointDataToCreate = {
              ...point,
              id_contract_clause: createdClause.id,
            };

            const createdPoint = await models.db1.ContractClausePoint.create(
              pointDataToCreate,
              { transaction: transaction1 },
            );

            // Sync Clause Logs for this Clause Point
            const pointLogsData = pointLogs.map((log) => ({
              ...log,
              id_contract_clause: createdClause.id,
              id_contract_clause_point: createdPoint.id,
            }));

            const pointLogsResult = await syncChildRecords({
              Model1: models.db1.ContractClauseLog,
              Model2: null,
              foreignKey: "id_contract_clause_point",
              parentId: createdPoint.id,
              newData: pointLogsData,
              transaction1,
              transaction2: null,
              isDoubleDatabase: false,
            });

            // 🔥 Process Clause Point Sub (all new) + nested Clause Point Sub Child
            const clausePointSubResult = [];
            for (const subData of pointSub) {
              const { clause_point_sub_child: subChild = [], ...sub } = subData;

              const subDataToCreate = {
                ...sub,
                id_contract_clause_point: createdPoint.id,
              };
              const createdSub = await models.db1.ContractClausePointSub.create(
                subDataToCreate,
                { transaction: transaction1 },
              );

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: createdSub.id,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: null,
                foreignKey: "id_contract_clause_point_sub",
                parentId: createdSub.id,
                newData: subChildData,
                transaction1,
                transaction2: null,
                isDoubleDatabase: false,
              });

              clausePointSubResult.push({
                clause_point_sub: createdSub.toJSON(),
                clause_point_sub_child: subChildResult,
              });
            }

            clausePointsResult.push({
              clause_point: createdPoint.toJSON(),
              clause_point_sub: clausePointSubResult,
              clause_logs: pointLogsResult,
            });
          }

          // Sync Clause Logs for the Clause itself
          const clauseLogsData = clause_logs.map((log) => ({
            ...log,
            id_contract_clause: createdClause.id,
            id_contract_clause_point: null,
          }));

          const clauseLogsResult = await syncChildRecords({
            Model1: models.db1.ContractClauseLog,
            Model2: null,
            foreignKey: "id_contract_clause",
            parentId: createdClause.id,
            newData: clauseLogsData,
            transaction1,
            transaction2: null,
            isDoubleDatabase: false,
          });

          clausesResult.push({
            clause: createdClause.toJSON(),
            clause_points: clausePointsResult,
            clause_logs: clauseLogsResult,
          });
        }

        // Update existing clauses
        for (const clauseData of clausesToUpdate) {
          const {
            id: clauseId,
            clause_point = [],
            clause_logs = [],
            ...clause
          } = clauseData;

          await models.db1.ContractClause.update(clause, {
            where: { id: clauseId },
            transaction: transaction1,
          });

          // Get existing clause points for this clause
          const existingPoints = await models.db1.ContractClausePoint.findAll({
            where: { id_contract_clause: clauseId },
            attributes: ["id"],
            transaction: transaction1,
          });
          const existingPointIds = existingPoints.map((p) => p.id);

          // Separate points into create, update
          const pointsToCreate = clause_point.filter((p) => !p.id);
          const pointsToUpdate = clause_point.filter((p) => p.id);
          const pointIdsToKeep = pointsToUpdate.map((p) => p.id);

          // Delete points that are not in the new data
          const pointIdsToDelete = existingPointIds.filter(
            (id) => !pointIdsToKeep.includes(id),
          );

          for (const pointId of pointIdsToDelete) {
            const subsToDelete =
              await models.db1.ContractClausePointSub.findAll({
                where: { id_contract_clause_point: pointId },
                attributes: ["id"],
                transaction: transaction1,
              });
            const subIdsForPoint = subsToDelete.map((s) => s.id);

            if (subIdsForPoint.length > 0) {
              await models.db1.ContractClausePointSubChild.destroy({
                where: { id_contract_clause_point_sub: subIdsForPoint },
                transaction: transaction1,
              });
            }

            await models.db1.ContractClausePointSub.destroy({
              where: { id_contract_clause_point: pointId },
              transaction: transaction1,
            });

            await models.db1.ContractClauseLog.destroy({
              where: { id_contract_clause_point: pointId },
              transaction: transaction1,
            });

            await models.db1.ContractClausePoint.destroy({
              where: { id: pointId },
              transaction: transaction1,
            });
          }

          const clausePointsResult = [];

          // Create new clause points
          for (const pointData of pointsToCreate) {
            const {
              clause_logs: pointLogs = [],
              clause_point_sub: pointSub = [],
              ...point
            } = pointData;

            const pointDataToCreate = {
              ...point,
              id_contract_clause: clauseId,
            };

            const createdPoint = await models.db1.ContractClausePoint.create(
              pointDataToCreate,
              { transaction: transaction1 },
            );

            // Sync Clause Logs for this new Clause Point
            const pointLogsData = pointLogs.map((log) => ({
              ...log,
              id_contract_clause: clauseId,
              id_contract_clause_point: createdPoint.id,
            }));

            const pointLogsResult = await syncChildRecords({
              Model1: models.db1.ContractClauseLog,
              Model2: null,
              foreignKey: "id_contract_clause_point",
              parentId: createdPoint.id,
              newData: pointLogsData,
              transaction1,
              transaction2: null,
              isDoubleDatabase: false,
            });

            // 🔥 Process Clause Point Sub (all new) + nested Clause Point Sub Child
            const clausePointSubResult = [];
            for (const subData of pointSub) {
              const { clause_point_sub_child: subChild = [], ...sub } = subData;

              const subDataToCreate = {
                ...sub,
                id_contract_clause_point: createdPoint.id,
              };
              const createdSub = await models.db1.ContractClausePointSub.create(
                subDataToCreate,
                { transaction: transaction1 },
              );

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: createdSub.id,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: null,
                foreignKey: "id_contract_clause_point_sub",
                parentId: createdSub.id,
                newData: subChildData,
                transaction1,
                transaction2: null,
                isDoubleDatabase: false,
              });

              clausePointSubResult.push({
                clause_point_sub: createdSub.toJSON(),
                clause_point_sub_child: subChildResult,
              });
            }

            clausePointsResult.push({
              clause_point: createdPoint.toJSON(),
              clause_point_sub: clausePointSubResult,
              clause_logs: pointLogsResult,
            });
          }

          // Update existing clause points
          for (const pointData of pointsToUpdate) {
            const {
              id: pointId,
              clause_logs: pointLogs = [],
              clause_point_sub: pointSub = [],
              ...point
            } = pointData;

            await models.db1.ContractClausePoint.update(point, {
              where: { id: pointId },
              transaction: transaction1,
            });

            // Sync Clause Logs for this Clause Point
            const pointLogsData = pointLogs.map((log) => ({
              ...log,
              id_contract_clause: clauseId,
              id_contract_clause_point: pointId,
            }));

            const pointLogsResult = await syncChildRecords({
              Model1: models.db1.ContractClauseLog,
              Model2: null,
              foreignKey: "id_contract_clause_point",
              parentId: pointId,
              newData: pointLogsData,
              transaction1,
              transaction2: null,
              isDoubleDatabase: false,
            });

            // 🔥 Process Clause Point Sub CRUD (create/update/delete) + nested Child
            const existingSubs =
              await models.db1.ContractClausePointSub.findAll({
                where: { id_contract_clause_point: pointId },
                attributes: ["id"],
                transaction: transaction1,
              });
            const existingSubIds = existingSubs.map((s) => s.id);

            const subsToCreate = pointSub.filter((s) => !s.id);
            const subsToUpdate = pointSub.filter((s) => s.id);
            const subIdsToKeep = subsToUpdate.map((s) => s.id);
            const subIdsToDelete = existingSubIds.filter(
              (sid) => !subIdsToKeep.includes(sid),
            );

            for (const subId of subIdsToDelete) {
              await models.db1.ContractClausePointSubChild.destroy({
                where: { id_contract_clause_point_sub: subId },
                transaction: transaction1,
              });
              await models.db1.ContractClausePointSub.destroy({
                where: { id: subId },
                transaction: transaction1,
              });
            }

            const clausePointSubResult = [];

            for (const subData of subsToCreate) {
              const { clause_point_sub_child: subChild = [], ...sub } = subData;

              const subDataToCreate = {
                ...sub,
                id_contract_clause_point: pointId,
              };
              const createdSub = await models.db1.ContractClausePointSub.create(
                subDataToCreate,
                { transaction: transaction1 },
              );

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: createdSub.id,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: null,
                foreignKey: "id_contract_clause_point_sub",
                parentId: createdSub.id,
                newData: subChildData,
                transaction1,
                transaction2: null,
                isDoubleDatabase: false,
              });

              clausePointSubResult.push({
                clause_point_sub: createdSub.toJSON(),
                clause_point_sub_child: subChildResult,
              });
            }

            for (const subData of subsToUpdate) {
              const {
                id: subId,
                clause_point_sub_child: subChild = [],
                ...sub
              } = subData;

              await models.db1.ContractClausePointSub.update(sub, {
                where: { id: subId },
                transaction: transaction1,
              });

              const subChildData = subChild.map((child) => ({
                ...child,
                id_contract_clause_point_sub: subId,
              }));
              const subChildResult = await syncChildRecords({
                Model1: models.db1.ContractClausePointSubChild,
                Model2: null,
                foreignKey: "id_contract_clause_point_sub",
                parentId: subId,
                newData: subChildData,
                transaction1,
                transaction2: null,
                isDoubleDatabase: false,
              });

              clausePointSubResult.push({
                id: subId,
                clause_point_sub_child: subChildResult,
              });
            }

            clausePointsResult.push({
              id: pointId,
              clause_point_sub: clausePointSubResult,
              clause_logs: pointLogsResult,
            });
          }

          // Sync Clause-level Logs (not tied to any clause_point)
          const clauseLogsData = clause_logs.map((log) => ({
            ...log,
            id_contract_clause: clauseId,
            id_contract_clause_point: null,
          }));

          const clauseLogsResult = await syncChildRecords({
            Model1: models.db1.ContractClauseLog,
            Model2: null,
            foreignKey: "id_contract_clause",
            parentId: clauseId,
            newData: clauseLogsData.filter(
              (log) => log.id_contract_clause_point === null,
            ),
            transaction1,
            transaction2: null,
            isDoubleDatabase: false,
          });

          clausesResult.push({
            id: clauseId,
            clause_points: clausePointsResult,
            clause_logs: clauseLogsResult,
          });
        }

        await transaction1.commit();
        console.log(`✅ Contract updated in DB1 only`);

        const updated = await this.getById(id, {}, isDoubleDatabase);

        return updated;
      }
    } catch (error) {
      console.error(`❌ Error updating Contract:`, error.message);

      if (transaction1) await transaction1.rollback();
      if (transaction2) await transaction2.rollback();

      throw new Error(`Failed to update Contract: ${error.message}`);
    }
  }

  /**
   * Submit contract - change status to "on verification" and add progress
   * @param {Number} id - Contract ID
   * @param {Boolean} isDoubleDatabase
   * @returns {Object} Updated contract
   */
  async submitContract(id, note, id_user, isDoubleDatabase = true) {
    return await this._changeStatusWithProgress(
      id,
      "on verification",
      "submited",
      note,
      note,
      id_user,
      isDoubleDatabase,
    );
  }

  /**
   * Approve contract - change status to "approved" and add progress with note
   * @param {Number} id - Contract ID
   * @param {String} note - Approval note
   * @param {Boolean} isDoubleDatabase
   * @returns {Object} Updated contract
   */
  async approveContract(id, note, id_user, isDoubleDatabase = true) {
    return await this._changeStatusWithProgress(
      id,
      "approved",
      "approved",
      note || "Contract approved",
      note,
      id_user,
      isDoubleDatabase,
    );
  }

  /**
   * Reject contract - change status to "rejected" and add progress with note
   * @param {Number} id - Contract ID
   * @param {String} note - Rejection note
   * @param {Boolean} isDoubleDatabase
   * @returns {Object} Updated contract
   */
  async rejectContract(id, note, id_user, isDoubleDatabase = true) {
    return await this._changeStatusWithProgress(
      id,
      "rejected",
      "rejected",
      note || "Contract rejected",
      note,
      id_user,
      isDoubleDatabase,
    );
  }

  /**
   * Send contract to customer - change status and add progress with note
   * @param {Number} id - Contract ID
   * @param {String} note - Note
   * @param {Boolean} isDoubleDatabase
   * @returns {Object} Updated contract
   */
  async sendToCustomer(id, note, id_user, isDoubleDatabase = true) {
    return await this._changeStatusWithProgress(
      id,
      "sending to customer",
      "sending to customer",
      note || "Contract sent to customer",
      note,
      id_user,
      isDoubleDatabase,
    );
  }

  /**
   * Customer approves contract - change status and add progress with note
   * @param {Number} id - Contract ID
   * @param {String} note - Note
   * @param {Boolean} isDoubleDatabase
   * @returns {Object} Updated contract
   */
  async approveByCustomer(id, note, id_user, isDoubleDatabase = true) {
    return await this._changeStatusWithProgress(
      id,
      "approve by customer",
      "approve by customer",
      note || "Contract approved by customer",
      note,
      id_user,
      isDoubleDatabase,
    );
  }

  /**
   * Customer rejects contract - change status and add progress with note
   * @param {Number} id - Contract ID
   * @param {String} note - Note
   * @param {Boolean} isDoubleDatabase
   * @returns {Object} Updated contract
   */
  async rejectByCustomer(id, note, id_user, isDoubleDatabase = true) {
    return await this._changeStatusWithProgress(
      id,
      "reject by customer",
      "reject by customer",
      note || "Contract rejected by customer",
      note,
      id_user,
      isDoubleDatabase,
    );
  }

  /**
   * Internal method to change contract status and add verification progress
   * @param {Number} id - Contract ID
   * @param {String} contractStatus - New contract status
   * @param {String} progressStatus - Verification progress status
   * @param {String} progressNote - Note for progress
   * @param {String} contractNote - Note to update in contract (optional)
   * @param {Boolean} isDoubleDatabase
   * @returns {Object} Updated contract
   */
  async _changeStatusWithProgress(
    id,
    contractStatus,
    progressStatus,
    progressNote,
    contractNote = null,
    id_user,
    isDoubleDatabase = true,
  ) {
    let transaction1 = null;
    let transaction2 = null;

    try {
      if (isDoubleDatabase) {
        transaction1 = await db1.transaction();
        transaction2 = await db2.transaction();

        console.log(
          `🔄 Changing Contract ID ${id} status to "${contractStatus}"...`,
        );

        // Prepare update data
        const updateData = { status: contractStatus };
        if (contractNote) {
          updateData.note = contractNote;
        }

        // 1. Update Contract status in both databases
        const [updatedRows1] = await this.Model1.update(updateData, {
          where: { id },
          transaction: transaction1,
        });

        const [updatedRows2] = await this.Model2.update(updateData, {
          where: { id },
          transaction: transaction2,
        });

        if (updatedRows1 === 0 && updatedRows2 === 0) {
          throw new Error(`Contract with ID ${id} not found`);
        }

        console.log(`✅ Updated Contract status in both databases`);

        // 2. Create ContractVerificationProgress
        const progressData = {
          id_contract: id,
          id_user: id_user,
          status: progressStatus,
          note: progressNote,
        };

        const progress1 = await models.db1.ContractVerificationProgress.create(
          progressData,
          { transaction: transaction1 },
        );

        const progressDataWithId = {
          ...progressData,
          id: progress1.id,
        };
        await models.db2.ContractVerificationProgress.create(
          progressDataWithId,
          {
            transaction: transaction2,
          },
        );

        if (contractStatus == "approve by customer") {
          const contractService1 = await models.db1.ContractService.update(
            { is_can_processed: true },
            {
              where: { id_contract: id },
              transaction: transaction1,
            },
          );

          const contractServiceDataWithId = {
            is_can_processed: true,
          };
          await models.db2.ContractService.update(contractServiceDataWithId, {
            where: { id_contract: id },
            transaction: transaction2,
          });
          console.log(`✅ Change ContractService is_can_processed to true`);
        }

        console.log(
          `✅ Created ContractVerificationProgress with status "${progressStatus}"`,
        );

        // Commit both transactions
        await transaction1.commit();
        await transaction2.commit();
        console.log(
          `✅ Contract status successfully changed to "${contractStatus}"`,
        );

        // Get updated contract
        const updated = await this.getById(id, {}, isDoubleDatabase);

        return updated;
      } else {
        // Single database (DB1 only)
        transaction1 = await db1.transaction();

        const updateData = { status: contractStatus };
        if (contractNote) {
          updateData.note = contractNote;
        }

        const [updatedRows] = await this.Model1.update(updateData, {
          where: { id },
          transaction: transaction1,
        });

        if (updatedRows === 0) {
          throw new Error(`Contract with ID ${id} not found`);
        }

        const progressData = {
          id_contract: id,
          id_user: id_user,
          status: progressStatus,
          note: progressNote,
        };

        await models.db1.ContractVerificationProgress.create(progressData, {
          transaction: transaction1,
        });

        if (contractStatus == "approve by customer") {
          await models.db1.ContractService.update(
            { is_can_processed: true },
            {
              where: { id_contract: id },
              transaction: transaction1,
            },
          );

          console.log(
            `✅ Change ContractService is_can_processed to true in DB1 only`,
          );
        }

        await transaction1.commit();
        console.log(
          `✅ Contract status changed to "${contractStatus}" in DB1 only`,
        );

        const updated = await this.getById(id, {}, isDoubleDatabase);

        return updated;
      }
    } catch (error) {
      console.error(`❌ Error changing Contract status:`, error.message);

      if (transaction1) await transaction1.rollback();
      if (transaction2) await transaction2.rollback();

      throw new Error(`Failed to change Contract status: ${error.message}`);
    }
  }
}

module.exports = new ContractService();
