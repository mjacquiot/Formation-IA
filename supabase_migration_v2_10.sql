-- ==========================================
-- FORMATION IA TERRITORIALE - MIGRATION NON-DESTRUCTIVE (v2.10)
-- ==========================================
-- À exécuter dans l'éditeur SQL de votre projet Supabase (SQL Editor).
-- Ajoute la table `public.html_submissions` (dépôt privé des fichiers index.html
-- des stagiaires), active le Realtime, durcit le RLS et crée la RPC sécurisée
-- `public.submit_html_file`.

-- 1. Table dédiée aux dépôts HTML des stagiaires
CREATE TABLE IF NOT EXISTS public.html_submissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id integer NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
    round_id integer NOT NULL DEFAULT 1,
    prenom text NOT NULL,
    filename text NOT NULL DEFAULT 'index.html',
    html_content text NOT NULL,
    size_bytes integer NOT NULL DEFAULT 0,
    submitted_at timestamp with time zone DEFAULT now(),
    CONSTRAINT unique_html_submission_per_round UNIQUE(session_id, round_id, prenom),
    CONSTRAINT html_submissions_size_limit CHECK (octet_length(html_content) <= 2097152)
);

CREATE INDEX IF NOT EXISTS idx_html_submissions_session_round
    ON public.html_submissions(session_id, round_id, submitted_at DESC);

-- 2. Activation du Temps Réel (Realtime)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        CREATE PUBLICATION supabase_realtime;
    END IF;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.html_submissions;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 3. Sécurité RLS (Confidentialité stricte : seul le formateur authentifié peut lire/gérer)
ALTER TABLE public.html_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Le formateur gere les depots html" ON public.html_submissions;
CREATE POLICY "Le formateur gere les depots html"
    ON public.html_submissions
    FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- 4. Fonction RPC sécurisée pour le dépôt anonyme des stagiaires (sans lecture possible des autres dépôts)
CREATE OR REPLACE FUNCTION public.submit_html_file(
    p_session_id integer,
    p_round_id integer,
    p_prenom text,
    p_filename text,
    p_html_content text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_state jsonb;
    v_drop_open boolean;
    v_drop_round integer;
    v_clean_prenom text;
    v_clean_filename text;
    v_size integer;
    v_row public.html_submissions;
BEGIN
    v_clean_prenom := trim(coalesce(p_prenom, ''));
    IF length(v_clean_prenom) < 2 OR v_clean_prenom = '__HOST__' THEN
        RAISE EXCEPTION 'Prénom invalide.';
    END IF;

    IF p_html_content IS NULL OR length(trim(p_html_content)) = 0 THEN
        RAISE EXCEPTION 'Le contenu HTML est vide.';
    END IF;

    v_size := octet_length(p_html_content);
    IF v_size > 2097152 THEN
        RAISE EXCEPTION 'Le fichier dépasse la limite autorisée de 2 Mo.';
    END IF;

    SELECT state INTO v_state FROM public.sessions WHERE id = p_session_id;
    IF v_state IS NULL THEN
        RAISE EXCEPTION 'Session introuvable.';
    END IF;

    v_drop_open := coalesce((v_state->>'htmlDropOpen')::boolean, false);
    v_drop_round := coalesce((v_state->>'htmlDropRound')::integer, 0);

    IF NOT v_drop_open OR v_drop_round <= 0 OR v_drop_round <> p_round_id THEN
        RAISE EXCEPTION 'Le dépôt de fichiers est actuellement fermé par le formateur.';
    END IF;

    v_clean_filename := coalesce(nullif(trim(p_filename), ''), 'index.html');

    INSERT INTO public.html_submissions (session_id, round_id, prenom, filename, html_content, size_bytes, submitted_at)
    VALUES (p_session_id, p_round_id, v_clean_prenom, v_clean_filename, p_html_content, v_size, now())
    ON CONFLICT (session_id, round_id, prenom)
    DO UPDATE SET
        filename = EXCLUDED.filename,
        html_content = EXCLUDED.html_content,
        size_bytes = EXCLUDED.size_bytes,
        submitted_at = now()
    RETURNING * INTO v_row;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'prenom', v_row.prenom,
        'filename', v_row.filename,
        'size_bytes', v_row.size_bytes,
        'submitted_at', v_row.submitted_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_html_file(integer, integer, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_html_file(integer, integer, text, text, text) TO anon, authenticated;
