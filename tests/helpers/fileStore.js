// In-memory File table for service tests. syncFiles records each sync in
// state.files ({ type, id, category }) and keeps the files it was given as rows
// in state.stored (a sync replaces the record's files of that category);
// File.findAll reads those rows and File.create adds rows (progress snapshots).
const { models } = require("../../src/models");
const fileService = require("../../src/services/file.service");

function mockFiles(patch, state) {
  const { File } = models.db1;
  state.files = [];
  state.stored = [];
  const nextId = () => state.stored.length + 1;
  patch(fileService, "syncFiles", async (type, id, files = [], opts) => {
    state.files.push({ type, id, category: opts.category });
    for (const row of state.stored)
      if (row.fileable_type === type && row.fileable_id == id && row.category === opts.category)
        row.is_active = false;
    for (const file of files)
      state.stored.push({
        ...file,
        id: nextId(),
        fileable_type: type,
        fileable_id: id,
        category: opts.category,
        is_active: true,
      });
  });
  patch(File, "findAll", async ({ where }) =>
    state.stored.filter((row) =>
      Object.entries(where).every(([key, value]) =>
        Array.isArray(value) ? value.includes(row[key]) : row[key] == value)));
  patch(File, "create", async (data) => {
    const row = { ...data, id: nextId() };
    state.stored.push(row);
    return row;
  });
}

// [category, url] of the active files on a progress row.
const progressFiles = (state, progressId) => state.stored
  .filter((row) => row.fileable_type === "invoice_verification_progress" && row.fileable_id == progressId && row.is_active)
  .map((row) => [row.category, row.url]);

module.exports = { mockFiles, progressFiles };
