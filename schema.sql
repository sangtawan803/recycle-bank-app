-- ==============================================================================
-- SQL SCHEMA FOR RECYCLE BANK MANAGEMENT SYSTEM
-- โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (รพ. ๕๐ พรรษา ฯ)
-- Supabase PostgreSQL Setup Script (Thailand Timezone + Indexes + Realtime)
-- ==============================================================================

-- 1. Create Tables

-- 1.1 Stores Table (ร้านค้ารับซื้อ)
CREATE TABLE IF NOT EXISTS public.stores (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT (NOW() AT TIME ZONE 'Asia/Bangkok')
);

-- 1.2 Waste Types Table (ประเภทมูลฝอย) - Custom ID: Pro-001, Pro-002, ...
CREATE TABLE IF NOT EXISTS public.waste_types (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    price_per_kg NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT (NOW() AT TIME ZONE 'Asia/Bangkok')
);

-- 1.3 Departments Table (รายชื่อหน่วยงาน) - Custom ID: CUS-001, CUS-002, ...
CREATE TABLE IF NOT EXISTS public.departments (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT (NOW() AT TIME ZONE 'Asia/Bangkok')
);

-- 1.4 Sales History Table (ประวัติการขายออก)
CREATE TABLE IF NOT EXISTS public.sales_history (
    id SERIAL PRIMARY KEY,
    sale_code VARCHAR(100), -- รหัสการขาย เช่น TX261204-4376
    year VARCHAR(10) NOT NULL,      -- ปี พ.ศ. (e.g. '2569')
    month VARCHAR(20) NOT NULL,     -- เดือน (e.g. 'ธ.ค.')
    time_no VARCHAR(20) NOT NULL DEFAULT '1', -- ครั้งที่ (1,2,3,4,5)
    created_at TIMESTAMPTZ DEFAULT NOW(),
    department_name VARCHAR(255) NOT NULL,
    store_name VARCHAR(255) NOT NULL,
    total_weight NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    department_welfare NUMERIC(12, 2) NOT NULL DEFAULT 0.00, -- สวัสดิการหน่วยงาน (80%)
    hospital_welfare NUMERIC(12, 2) NOT NULL DEFAULT 0.00,   -- สวัสดิการโรงพยาบาล (20%)
    net_paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,     -- จำนวนเงินตัวเลข (80%)
    net_paid_text VARCHAR(255),                               -- จำนวนเงินตัวอักษรภาษาไทย
    recorder VARCHAR(255) NOT NULL,
    slip_url TEXT
);

-- 1.5 Sale Items Table (รายการขายรายละเอียดขยะ)
CREATE TABLE IF NOT EXISTS public.sale_items (
    id SERIAL PRIMARY KEY,
    sale_code VARCHAR(100), -- รหัสการขาย เชื่อมโยงกับ sales_history.sale_code
    department_code VARCHAR(50), -- รหัสหน่วยงาน (CUS-xxx)
    waste_type_id VARCHAR(50),
    waste_type_name VARCHAR(255) NOT NULL,
    weight NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    price_per_kg NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    total_price NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(50) DEFAULT 'เสร็จสิ้น',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 1.6 Line Users Table (LineUsers สำหรับการแจ้งเตือนแบบเรียลไทม์)
CREATE TABLE IF NOT EXISTS public.line_users (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(255) UNIQUE NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    timestamp TIMESTAMPTZ DEFAULT NOW(),
    subscribe BOOLEAN DEFAULT TRUE,
    department_name VARCHAR(255)
);

-- 1.7 Users Table (ผู้ใช้งานระบบ & RBAC)
CREATE TABLE IF NOT EXISTS public.users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL CHECK (role IN ('Admin', 'User', 'Viewer')),
    full_name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ==============================================================================
-- 2. ALTER SCRIPTS & PERFORMANCE INDEXES
-- ==============================================================================
ALTER TABLE public.sales_history ADD COLUMN IF NOT EXISTS sale_code VARCHAR(100);
ALTER TABLE public.sales_history ADD COLUMN IF NOT EXISTS slip_url TEXT;
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS sale_code VARCHAR(100);
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS department_code VARCHAR(50);

CREATE INDEX IF NOT EXISTS idx_sales_history_sale_code ON public.sales_history (sale_code);
CREATE INDEX IF NOT EXISTS idx_sales_history_created_at ON public.sales_history (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_history_year_month ON public.sales_history (year, month);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale_code ON public.sale_items (sale_code);
CREATE INDEX IF NOT EXISTS idx_sale_items_dept_code ON public.sale_items (department_code);
CREATE INDEX IF NOT EXISTS idx_line_users_timestamp ON public.line_users (timestamp DESC);

-- ==============================================================================
-- 3. ENABLE SUPABASE REALTIME FOR LIVE QR SCAN & MULTI-DEVICE SYNC
-- ==============================================================================
DO $$
DECLARE
    tbl text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['line_users', 'sales_history', 'sale_items', 'departments', 'waste_types', 'stores'] LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION WHEN duplicate_object THEN
            NULL;
        END;
    END LOOP;
END $$;

-- ==============================================================================
-- 4. SYNC SERIAL SEQUENCES WITH MAX(id) TO PREVENT ID COLLISIONS
-- ==============================================================================
SELECT setval(pg_get_serial_sequence('public.stores', 'id'), COALESCE((SELECT MAX(id) FROM public.stores), 1), true);
SELECT setval(pg_get_serial_sequence('public.sales_history', 'id'), COALESCE((SELECT MAX(id) FROM public.sales_history), 1), true);
SELECT setval(pg_get_serial_sequence('public.sale_items', 'id'), COALESCE((SELECT MAX(id) FROM public.sale_items), 1), true);
SELECT setval(pg_get_serial_sequence('public.line_users', 'id'), COALESCE((SELECT MAX(id) FROM public.line_users), 1), true);
SELECT setval(pg_get_serial_sequence('public.users', 'id'), COALESCE((SELECT MAX(id) FROM public.users), 1), true);

-- ==============================================================================
-- 5. ENABLE ROW LEVEL SECURITY (RLS) & POLICIES
-- ==============================================================================
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waste_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.line_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl text;
BEGIN
    FOR tbl IN SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' LOOP
        EXECUTE format('DROP POLICY IF EXISTS "Select_%I" ON public.%I', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS "Insert_%I" ON public.%I', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS "Update_%I" ON public.%I', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS "Delete_%I" ON public.%I', tbl, tbl);

        EXECUTE format('CREATE POLICY "Select_%I" ON public.%I FOR SELECT USING (true)', tbl, tbl);
        EXECUTE format('CREATE POLICY "Insert_%I" ON public.%I FOR INSERT WITH CHECK (true)', tbl, tbl);
        EXECUTE format('CREATE POLICY "Update_%I" ON public.%I FOR UPDATE USING (true) WITH CHECK (true)', tbl, tbl);
        EXECUTE format('CREATE POLICY "Delete_%I" ON public.%I FOR DELETE USING (true)', tbl, tbl);
    END LOOP;
END $$;

-- ==============================================================================
-- 6. SEED SAMPLE INITIAL DATA (Only inserted if not already present)
-- ==============================================================================
INSERT INTO public.users (username, password, role, full_name)
VALUES
  ('Sangtawan', 'Sangtawan123456789', 'Admin', 'นายแสงตะวัน ชาวเขา'),
  ('user_staff', 'user123456', 'User', 'เจ้าหน้าที่ บันทึกข้อมูล'),
  ('viewer_guest', 'viewer123456', 'Viewer', 'ผู้ดูข้อมูล ทั่วไป')
ON CONFLICT (username) DO NOTHING;
