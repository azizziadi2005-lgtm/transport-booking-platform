INSERT INTO vehicules (immatriculation, capacite, disponibilite)
VALUES ('TEST-001', 4, TRUE)
ON CONFLICT (immatriculation) DO NOTHING;

INSERT INTO trajets (
    ville_depart,
    ville_arrivee,
    date_depart,
    prix,
    vehicule_id
)
SELECT
    'Paris',
    'Lyon',
    CURRENT_TIMESTAMP + INTERVAL '7 days',
    45.00,
    id
FROM vehicules
WHERE immatriculation = 'TEST-001'
  AND NOT EXISTS (
      SELECT 1
      FROM trajets
      WHERE ville_depart = 'Paris'
        AND ville_arrivee = 'Lyon'
        AND date_depart > CURRENT_TIMESTAMP
  );
