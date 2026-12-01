const { DataTypes } = require("sequelize");

// Master of meeting rooms (docs/recruitment-offering-requirement.md, R1). Chosen
// for an offline HR or user interview; generic, so other modules may use it too.
// The name is unique among active rooms.
module.exports = (sequelize) => {
  const MeetingRoom = sequelize.define(
    "MeetingRoom",
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      name: { type: DataTypes.STRING(255), allowNull: false },
      location: { type: DataTypes.STRING(255), allowNull: true, comment: "e.g. building, floor" },
      capacity: { type: DataTypes.INTEGER, allowNull: true, comment: "Number of people" },
      description: { type: DataTypes.TEXT, allowNull: true },
      is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    {
      tableName: "meeting_rooms",
      timestamps: true,
      underscored: true,
      indexes: [{ fields: ["is_active", "name"] }],
    },
  );
  return MeetingRoom;
};
