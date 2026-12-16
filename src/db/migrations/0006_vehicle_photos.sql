-- IMPORTANT: Clear development parking_sessions rows before applying this migration:
-- DELETE FROM parking_sessions;
-- Every session now requires an entry photo. Do not clear production data.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM parking_sessions LIMIT 1) THEN
    RAISE EXCEPTION 'Clear development parking_sessions rows first: DELETE FROM parking_sessions;';
  END IF;
END $$;

CREATE TYPE photo_capture_type AS ENUM ('ENTRY', 'EXIT');
CREATE TABLE vehicle_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  capture_type photo_capture_type NOT NULL,
  object_key varchar(300) NOT NULL,
  content_type varchar(60) NOT NULL,
  byte_size integer NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL,
  checksum_sha256 char(64) NOT NULL,
  uploaded_by uuid NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  deleted_at timestamptz,
  deleted_reason varchar(200),
  CONSTRAINT vehicle_photos_organization_id_organizations_id_fk
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT vehicle_photos_lot_id_parking_lots_id_fk
    FOREIGN KEY (lot_id) REFERENCES parking_lots(id) ON DELETE RESTRICT,
  CONSTRAINT vehicle_photos_uploaded_by_users_id_fk
    FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX vehicle_photos_object_key_idx ON vehicle_photos USING btree (object_key);
CREATE INDEX vehicle_photos_org_created_at_idx ON vehicle_photos USING btree (organization_id, created_at);
CREATE INDEX vehicle_photos_deleted_at_idx ON vehicle_photos USING btree (deleted_at);

ALTER TABLE parking_sessions
  DROP COLUMN entry_photo_url,
  DROP COLUMN exit_photo_url,
  ADD COLUMN entry_photo_id uuid NOT NULL,
  ADD COLUMN exit_photo_id uuid;
ALTER TABLE parking_sessions
  ADD CONSTRAINT parking_sessions_entry_photo_id_vehicle_photos_id_fk
    FOREIGN KEY (entry_photo_id) REFERENCES vehicle_photos(id) ON DELETE RESTRICT,
  ADD CONSTRAINT parking_sessions_exit_photo_id_vehicle_photos_id_fk
    FOREIGN KEY (exit_photo_id) REFERENCES vehicle_photos(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX parking_sessions_entry_photo_id_idx ON parking_sessions USING btree (entry_photo_id);
CREATE UNIQUE INDEX parking_sessions_exit_photo_id_idx ON parking_sessions USING btree (exit_photo_id);
