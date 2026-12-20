const express = require('express');
const {
    listTrips,
    listTripReservations,
    getReservation,
    verifyReservation
} = require('../controllers/chauffeurController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate, requireRole('chauffeur'));
router.get('/trajets', listTrips);
router.get('/trajets/:trajetId/reservations', listTripReservations);
router.get('/reservations/:id', getReservation);
router.patch('/reservations/:id/verifier', verifyReservation);

module.exports = router;
