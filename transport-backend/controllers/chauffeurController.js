const pool = require('../config/database');

async function listTrips(req, res) {
    try {
        const result = await pool.query(
            `SELECT t.id, t.ville_depart, t.ville_arrivee, t.date_depart, t.prix,
                    t.vehicule_id, v.capacite
             FROM trajets t
             LEFT JOIN vehicules v ON v.id = t.vehicule_id
             ORDER BY t.date_depart`
        );
        res.json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la récupération des trajets' });
    }
}

async function listTripReservations(req, res) {
    try {
        const result = await pool.query(
            `SELECT r.id, r.utilisateur_id, r.trajet_id, r.numero_place, r.statut,
                    u.nom, u.email
             FROM reservations r
             JOIN utilisateurs u ON u.id = r.utilisateur_id
             WHERE r.trajet_id = $1
             ORDER BY r.numero_place`,
            [req.params.trajetId]
        );
        res.json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la récupération des réservations' });
    }
}

async function getReservation(req, res) {
    try {
        const result = await pool.query(
            `SELECT r.id, r.utilisateur_id, r.trajet_id, r.numero_place, r.statut,
                    u.nom, u.email
             FROM reservations r
             JOIN utilisateurs u ON u.id = r.utilisateur_id
             WHERE r.id = $1`,
            [req.params.id]
        );
        if (!result.rows[0]) {
            return res.status(404).json({ message: 'Réservation introuvable' });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la récupération de la réservation' });
    }
}

async function verifyReservation(req, res) {
    try {
        const result = await pool.query(
            `UPDATE reservations SET statut = 'Vérifiée'
             WHERE id = $1
             RETURNING id, utilisateur_id, trajet_id, numero_place, statut`,
            [req.params.id]
        );
        if (!result.rows[0]) {
            return res.status(404).json({ message: 'Réservation introuvable' });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la vérification de la réservation' });
    }
}

module.exports = { listTrips, listTripReservations, getReservation, verifyReservation };
