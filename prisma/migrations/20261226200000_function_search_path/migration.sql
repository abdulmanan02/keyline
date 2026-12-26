-- These run with the owner's rights. Unless pg_temp is named, it is searched first, so a temporary
-- table with the right name could stand in for the real one.
ALTER FUNCTION app_request_has_visit(text) SET search_path = public, pg_temp;
ALTER FUNCTION rate_limit_hit(text, integer) SET search_path = public, pg_temp;
