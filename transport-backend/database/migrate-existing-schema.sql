BEGIN;

ALTER TABLE IF EXISTS reservation RENAME TO reservations;
ALTER TABLE IF EXISTS reservations RENAME COLUMN untilisateur_id TO utilisateur_id;
ALTER TABLE IF EXISTS reservations RENAME COLUMN status TO statut;
ALTER TABLE IF EXISTS trajets RENAME COLUMN vile_arrivee TO ville_arrivee;

CREATE UNIQUE INDEX IF NOT EXISTS reservations_place_active_unique
ON reservations (trajet_id, numero_place)
WHERE statut <> 'Annulée';

COMMIT;
