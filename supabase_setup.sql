-- ==========================================
-- FORMATION IA TERRITORIALE - SUPABASE SETUP
-- ==========================================
-- Exécutez ce script dans l'éditeur SQL de votre projet Supabase (https://supabase.com)
-- N'oubliez pas de sélectionner la région Europe/Francfort pour la conformité RGPD.

-- 1. Nettoyage (optionnel si ré-installation)
DROP TABLE IF EXISTS public.html_submissions CASCADE;
DROP TABLE IF EXISTS public.votes CASCADE;
DROP TABLE IF EXISTS public.presences CASCADE;
DROP TABLE IF EXISTS public.sessions CASCADE;

-- 2. Table des Sessions (Contrôle de l'état de la formation par le formateur)
CREATE TABLE public.sessions (
    id integer PRIMARY KEY,
    active_theme_id text,
    active_slide_index integer DEFAULT 0,
    active_poll_id text,
    show_results boolean DEFAULT false,
    active_exercise_id integer,
    state jsonb DEFAULT '{}'::jsonb,
    updated_at timestamp with time zone DEFAULT now()
);

-- Insérer la session par défaut n°1
INSERT INTO public.sessions (id, active_theme_id, active_slide_index, show_results, state) 
VALUES (1, 'histoire-ia', 0, false, '{}'::jsonb) 
ON CONFLICT (id) DO NOTHING;

-- 3. Table des Présences (Liste des stagiaires connectés)
CREATE TABLE public.presences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id integer REFERENCES public.sessions(id) ON DELETE CASCADE,
    prenom text NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now()
);

-- Index pour accélérer le nettoyage
CREATE INDEX idx_presences_last_seen ON public.presences(last_seen_at);

-- 4. Table des Votes (Comptabilisation des réponses et soumissions d'exercices)
CREATE TABLE public.votes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id integer REFERENCES public.sessions(id) ON DELETE CASCADE,
    poll_id text NOT NULL, -- Peut être un ID de quiz (ex. "Q1") ou d'exercice (ex. "ex-5")
    prenom text NOT NULL,
    reponse text NOT NULL, -- Option A/B/C/D ou texte libre rédigé pour un exercice
    is_correct boolean DEFAULT NULL, -- NULL pour les sondages et les exercices, TRUE/FALSE pour les quiz
    created_at timestamp with time zone DEFAULT now(),
    -- Contrainte d'unicité pour empêcher de voter plusieurs fois pour la même question
    CONSTRAINT unique_session_poll_user UNIQUE(session_id, poll_id, prenom)
);

-- 4bis. Table des Dépôts HTML Stagiaires (confidentielle, purgée entre sessions)
CREATE TABLE public.html_submissions (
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

CREATE INDEX idx_html_submissions_session_round ON public.html_submissions(session_id, round_id, submitted_at DESC);

-- ==========================================
-- 5. ACTIVATION DU TEMPS RÉEL (REALTIME)
-- ==========================================
-- Indique à Supabase de diffuser les modifications de ces tables aux navigateurs abonnés.

-- Créer la publication si elle n'existe pas
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

-- Retirer les anciennes tables de la publication si elles y étaient déjà (évite les doublons)
do $$
begin
  alter publication supabase_realtime drop table public.sessions, public.presences, public.votes, public.html_submissions;
exception when others then
  -- Ignore les erreurs si les tables n'y sont pas associées
end $$;

alter publication supabase_realtime add table public.sessions, public.presences, public.votes, public.html_submissions;

-- ==========================================
-- 6. POLITIQUES DE SÉCURITÉ (RLS)
-- ==========================================
-- Active la protection au niveau de la base de données.

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.presences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.html_submissions ENABLE ROW LEVEL SECURITY;

-- POLITIQUES SUR LA TABLE SESSIONS
-- Tout le monde peut voir la slide active
CREATE POLICY "Tout le monde peut voir la session active" 
ON public.sessions FOR SELECT USING (true);

-- Seul le formateur authentifié (admin@admin.fr) peut modifier la session
CREATE POLICY "Seul le formateur connecté peut modifier la session" 
ON public.sessions FOR ALL TO authenticated USING (true) WITH CHECK (true);


-- POLITIQUES SUR LA TABLE PRESENCES
-- Tout le monde peut voir qui est connecté
CREATE POLICY "Tout le monde peut voir les presences" 
ON public.presences FOR SELECT USING (true);

-- Les stagiaires anonymes peuvent déclarer leur prénom
CREATE POLICY "Tout le monde peut s'inscrire en presence" 
ON public.presences FOR INSERT WITH CHECK (true);

-- Les stagiaires peuvent mettre à jour leur battement de coeur (last_seen_at)
CREATE POLICY "Stagiaires peuvent mettre a jour presence" 
ON public.presences FOR UPDATE USING (true) WITH CHECK (true);

-- Seul le formateur authentifié peut déconnecter ou nettoyer des présences
CREATE POLICY "Seul le formateur peut supprimer des presences" 
ON public.presences FOR DELETE TO authenticated USING (true);


-- POLITIQUES SUR LA TABLE VOTES
-- Tout le monde peut lire les votes (pour voir les statistiques ou sa réponse)
CREATE POLICY "Tout le monde peut lire les votes" 
ON public.votes FOR SELECT USING (true);

-- Les stagiaires anonymes peuvent insérer leur vote (sans usurper __HOST__)
CREATE POLICY "Tout le monde peut voter" 
ON public.votes FOR INSERT WITH CHECK (prenom <> '__HOST__');

-- Les stagiaires anonymes peuvent corriger leur vote (sans toucher à __HOST__)
CREATE POLICY "Tout le monde peut modifier son vote" 
ON public.votes FOR UPDATE USING (prenom <> '__HOST__') WITH CHECK (prenom <> '__HOST__');

-- Seul le formateur authentifié peut supprimer/réinitialiser des votes ou gérer __HOST__
CREATE POLICY "Le formateur gere tous les votes" 
ON public.votes FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- POLITIQUES SUR LA TABLE HTML_SUBMISSIONS (Strictement privé : formateur authentifié uniquement)
CREATE POLICY "Le formateur gere les depots html"
ON public.html_submissions FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Fonction RPC sécurisée permettant aux stagiaires anonymes de déposer leur index.html
-- uniquement lorsque le dépôt est ouvert par le formateur, sans pouvoir lire les autres dépôts.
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
