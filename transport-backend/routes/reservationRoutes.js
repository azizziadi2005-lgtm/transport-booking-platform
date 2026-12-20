const express = require('express');
const {
    createReservation,
    listMyReservations,
    cancelReservation
} = require('../controllers/reservationController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate, requireRole('client'));
router.get('/', listMyReservations);
router.post('/', createReservation);
router.delete('/:id', cancelReservation);

module.exports = router;
