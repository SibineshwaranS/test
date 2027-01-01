const express = require('express');
const adminController = require('../controllers/adminController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

router.get('/overview', adminController.getOverview);
router.get('/candidates', adminController.listCandidates);
router.get('/candidates/:id', adminController.getCandidateDetail);

router.get('/questions', adminController.listQuestions);
router.post('/questions', adminController.createQuestion);
router.put('/questions/:id', adminController.updateQuestion);
router.delete('/questions/:id', adminController.deleteQuestion);
router.post('/questions/:id/verify-sql', adminController.verifyQuestionSql);

router.get('/results', adminController.listResults);
router.get('/results/export', adminController.exportResults);
router.get('/results/:sessionId/details', adminController.getResultDetails);

router.get('/violations', adminController.listViolations);

router.get('/assessments', adminController.listAssessments);
router.put('/assessments/:id', adminController.updateAssessment);

module.exports = router;
