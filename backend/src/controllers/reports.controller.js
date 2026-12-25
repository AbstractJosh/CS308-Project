// Sprint 4, SCRUM-121 (Murat): the sales manager's reports.
import * as reportService from '../services/report.service.js';

// GET /admin/reports/profit -> 200 { days }. The query is checked before this.
export async function profit(req, res, next) {
  try {
    const days = await reportService.getProfitReport(req.validatedQuery);
    res.json({ days });
  } catch (err) {
    next(err);
  }
}
