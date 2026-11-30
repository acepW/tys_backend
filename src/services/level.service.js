const { Op } = require("sequelize");
const DualDatabaseService = require("./dualDatabase.service");

class LevelService extends DualDatabaseService {
  constructor() {
    super("Level");
  }

  /**
   * Check if an active level with this name already exists.
   * Inactive (soft-deleted) levels are ignored so the name can be reused.
   * @param {String} levelName
   * @param {Number|null} excludeId
   * @param {Boolean} isDoubleDatabase
   * @returns {Boolean}
   */
  async checkLevelExists(levelName, excludeId = null, isDoubleDatabase = true) {
    const where = { level_name: levelName, is_active: true };
    if (excludeId) where.id = { [Op.ne]: excludeId };
    const existing = await this.findOne({ where }, isDoubleDatabase);
    return existing !== null;
  }
}

module.exports = new LevelService();
