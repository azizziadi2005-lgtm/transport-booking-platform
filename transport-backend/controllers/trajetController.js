const pool = require('../config/database');

async function listTrajets(req, res) {
    try {
        const result = await pool.query(
            `SELECT t.id, t.ville_depart, t.ville_arrivee, t.date_depart, t.prix,
                    t.vehicule_id, v.capacite,
                    v.capacite - COUNT(r.id) FILTER (WHERE r.statut <> 'Annulée') AS places_disponibles
             FROM trajets t
             LEFT JOIN vehicules v ON v.id = t.vehicule_id
             LEFT JOIN reservations r ON r.trajet_id = t.id
             GROUP BY t.id, v.capacite
             ORDER BY t.date_depart`
        );
        res.json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la récupération des trajets' });
    }
}

async function getTrajet(req, res) {
    try {
        const result = await pool.query(
            `SELECT t.id, t.ville_depart, t.ville_arrivee, t.date_depart, t.prix,
                    t.vehicule_id, v.capacite,
                    v.capacite - COUNT(r.id) FILTER (WHERE r.statut <> 'Annulée') AS places_disponibles
             FROM trajets t
             LEFT JOIN vehicules v ON v.id = t.vehicule_id
             LEFT JOIN reservations r ON r.trajet_id = t.id
             WHERE t.id = $1
             GROUP BY t.id, v.capacite`,
            [req.params.id]
        );
        if (!result.rows[0]) {
            return res.status(404).json({ message: 'Trajet introuvable' });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la récupération du trajet' });
    }
}

module.exports = { listTrajets, getTrajet };
