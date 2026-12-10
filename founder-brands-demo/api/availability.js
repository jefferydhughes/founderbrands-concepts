// GET /api/availability -> { mode: "demo" } or { mode: "live", live: true|false, reason, book }
// The room link is never returned here; visitors get it only after leaving a name and email.
const { availability } = require('./_live');

module.exports = async (req, res) => {
  const a = await availability();
  res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=30');
  res.status(200).json(a);
};
