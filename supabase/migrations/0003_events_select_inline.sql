-- can_read_event() consulta events con la instantánea de la sentencia y no ve la fila recién insertada,
-- así que INSERT ... RETURNING (crear evento) fallaba con "new row violates row-level security policy".
-- Se comprueban las columnas de la propia fila directamente.
alter policy "leer eventos" on public.events
  using (published or owner_id = (select auth.uid()) or public.can_read_event(id));
