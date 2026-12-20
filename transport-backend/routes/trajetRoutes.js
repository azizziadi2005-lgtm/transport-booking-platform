const express = require('express');
const { listTrajets, getTrajet } = require('../controllers/trajetController');

const router = express.Router();

router.get('/', listTrajets);
router.get('/:id', getTrajet);

module.exports = router;
