CREATE TABLE IF NOT EXISTS utilisateurs (
    id SERIAL PRIMARY KEY,
    nom VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    mot_de_passe VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('client', 'chauffeur'))
);

CREATE TABLE IF NOT EXISTS vehicules (
    id SERIAL PRIMARY KEY,
    immatriculation VARCHAR(50) UNIQUE NOT NULL,
    capacite INT NOT NULL CHECK (capacite > 0),
    disponibilite BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS trajets (
    id SERIAL PRIMARY KEY,
    ville_depart VARCHAR(100) NOT NULL,
    ville_arrivee VARCHAR(100) NOT NULL,
    date_depart TIMESTAMP NOT NULL,
    prix DECIMAL(10, 2) NOT NULL CHECK (prix >= 0),
    vehicule_id INT REFERENCES vehicules(id)
);

CREATE TABLE IF NOT EXISTS reservations (
    id SERIAL PRIMARY KEY,
    utilisateur_id INT REFERENCES utilisateurs(id),
    trajet_id INT REFERENCES trajets(id),
    numero_place INT NOT NULL CHECK (numero_place > 0),
    statut VARCHAR(30) DEFAULT 'En attente'
);

CREATE UNIQUE INDEX IF NOT EXISTS reservations_place_active_unique
ON reservations (trajet_id, numero_place)
WHERE statut <> 'Annulée';
