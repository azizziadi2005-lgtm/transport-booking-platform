const pool = require('../config/database');

async function createReservation(req, res) {
    const { trajet_id, numero_place } = req.body;
    if (!trajet_id || !Number.isInteger(numero_place) || numero_place < 1) {
        return res.status(400).json({ message: 'Trajet et numéro de place valides requis' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const trip = await client.query(
            `SELECT t.id, v.capacite
             FROM trajets t
             JOIN vehicules v ON v.id = t.vehicule_id
             WHERE t.id = $1
             FOR UPDATE`,
            [trajet_id]
        );
        if (!trip.rows[0]) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Trajet introuvable' });
        }
        if (numero_place > trip.rows[0].capacite) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Numéro de place invalide' });
        }

        const duplicate = await client.query(
            `SELECT id FROM reservations
             WHERE trajet_id = $1 AND numero_place = $2 AND statut <> 'Annulée'`,
            [trajet_id, numero_place]
        );
        if (duplicate.rows[0]) {
            await client.query('ROLLBACK');
            return res.status(409).json({ message: 'Cette place est déjà réservée' });
        }

        const result = await client.query(
            `INSERT INTO reservations (utilisateur_id, trajet_id, numero_place)
             VALUES ($1, $2, $3)
             RETURNING id, utilisateur_id, trajet_id, numero_place, statut`,
            [req.user.id, trajet_id, numero_place]
        );
        await client.query('COMMIT');
        res.status(201).json(result.rows[0]);
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ message: 'Cette place est déjà réservée' });
        }
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la création de la réservation' });
    } finally {
        client.release();
    }
}

async function listMyReservations(req, res) {
    try {
        const result = await pool.query(
            `SELECT r.id, r.numero_place, r.statut, t.id AS trajet_id,
                    t.ville_depart, t.ville_arrivee, t.date_depart, t.prix
             FROM reservations r
             JOIN trajets t ON t.id = r.trajet_id
             WHERE r.utilisateur_id = $1
             ORDER BY t.date_depart`,
            [req.user.id]
        );
        res.json(result.rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de la récupération des réservations' });
    }
}

async function cancelReservation(req, res) {
    try {
        const result = await pool.query(
            `UPDATE reservations SET statut = 'Annulée'
             WHERE id = $1 AND utilisateur_id = $2 AND statut <> 'Annulée'
             RETURNING id, trajet_id, numero_place, statut`,
            [req.params.id, req.user.id]
        );
        if (!result.rows[0]) {
            return res.status(404).json({ message: 'Réservation introuvable ou déjà annulée' });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Erreur lors de l’annulation de la réservation' });
    }
}

module.exports = { createReservation, listMyReservations, cancelReservation };
