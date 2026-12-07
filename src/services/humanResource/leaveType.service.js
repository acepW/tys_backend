const { Op } = require("sequelize");
const DualDatabaseService = require("../dualDatabase.service");

class LeaveTypeService extends DualDatabaseService {
  constructor() {
    super("LeaveType");
  }

  async getAll(filters = {}) {
    const where = {};
    if (filters.is_active !== undefined) where.is_active = filters.is_active;
    if (filters.search) where.name = { [Op.like]: `%${filters.search}%` };
    return this.findAll({ where, order: [["id", "ASC"]] });
  }

  // Name is unique; MySQL's default collation makes the check case-insensitive.
  async nameTaken(name, exceptId = null) {
    const where = { name };
    if (exceptId) where.id = { [Op.ne]: exceptId };
    return Boolean(await this.findOne({ where }));
  }
}

module.exports = new LeaveTypeService();
