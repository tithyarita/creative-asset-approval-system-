<script setup>
import { RouterLink } from 'vue-router'
</script>

<template>
  <div class="home">
    <header class="site-header">
      <router-link to="/" class="brand" aria-label="AssetFlow home">
        <span class="brand-mark">A</span>
        <span>
          <strong>AssetFlow</strong>
          <small>Creative operations</small>
        </span>
      </router-link>
      <nav class="site-nav" aria-label="Main navigation">
        <router-link to="/about">About</router-link>
        <router-link to="/login" class="nav-login">Sign in <span aria-hidden="true">-&gt;</span></router-link>
      </nav>
    </header>

    <section class="hero">
      <div class="hero-content">
        <div class="hero-badge"><span></span> The calm way to ship creative</div>
        <h1 class="hero-title">Make great work.<br /><em>Move it forward.</em></h1>
        <p class="hero-subtitle">
          AssetFlow gives creative teams one clear place to review, annotate, and approve every deliverable.
        </p>
        <div class="hero-actions">
          <router-link to="/login" class="btn-primary">Open your workspace <span aria-hidden="true">-&gt;</span></router-link>
          <router-link to="/about" class="btn-secondary">See how it works</router-link>
        </div>
        <div class="hero-stats">
          <div class="stat">
            <span class="stat-number">10k<span>+</span></span>
            <span class="stat-label">assets approved</span>
          </div>
          <div class="stat-divider"></div>
          <div class="stat">
            <span class="stat-number">500<span>+</span></span>
            <span class="stat-label">active teams</span>
          </div>
          <div class="stat-divider"></div>
          <div class="stat">
            <span class="stat-number">99.9<span>%</span></span>
            <span class="stat-label">platform uptime</span>
          </div>
        </div>
      </div>
      <div class="hero-visual">
        <div class="board-window">
          <div class="board-topbar"><span class="board-brand">ASSETFLOW</span><span>Campaign / Spring launch</span><span class="board-avatar">JR</span></div>
          <div class="board-body">
            <aside class="board-sidebar"><span class="sidebar-line active"></span><span class="sidebar-line"></span><span class="sidebar-line"></span><span class="sidebar-line short"></span></aside>
            <div class="board-content">
              <div class="board-heading"><span><small>PROJECT / 04</small><strong>Spring launch</strong></span><i>•••</i></div>
              <div class="board-grid">
                <div class="asset-tile asset-tile-main"><span class="asset-label">Hero film / v03</span><div class="asset-sun"></div><div class="asset-copy">A new<br /><b>season</b><br />begins.</div><div class="asset-comment">3</div></div>
                <div class="asset-tile asset-tile-small"><span class="asset-label">Social / 01</span><div class="asset-shape"></div><div class="asset-status approved">Approved</div></div>
                <div class="asset-tile asset-tile-small pale"><span class="asset-label">OOH / 02</span><div class="asset-status review">In review</div></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="features">
      <div class="features-inner">
        <div class="section-intro"><div class="section-label">Built for momentum</div><h2 class="section-title">Less chasing.<br /><em>More making.</em></h2><p>Everything your team needs to turn feedback into finished work, without losing the thread.</p></div>
        <div class="features-grid">
          <div class="feature-card">
            <div class="feature-icon" style="--icon-bg: #ede9fe; --icon-color: #6366f1;">
              <svg viewBox="0 0 24 24" width="24" height="24">
                <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>
                <path d="M14 2V8H20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>
                <path d="M9 15L11 17L15 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
            <span class="feature-index">01</span><h3>One source of truth</h3>
            <p>Keep every file, version, and decision together so the right work is always easy to find.</p>
          </div>
          <div class="feature-card">
            <div class="feature-icon" style="--icon-bg: #fce7f3; --icon-color: #ec4899;">
              <svg viewBox="0 0 24 24" width="24" height="24">
                <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
                <path d="M2 17L12 22L22 17" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
                <path d="M2 12L12 17L22 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
              </svg>
            </div>
            <span class="feature-index">02</span><h3>Feedback with context</h3>
            <p>Leave precise comments and annotations directly on the work, right where they matter.</p>
          </div>
          <div class="feature-card">
            <div class="feature-icon" style="--icon-bg: #dbeafe; --icon-color: #3b82f6;">
              <svg viewBox="0 0 24 24" width="24" height="24">
                <path d="M17 21V19C17 17.9 16.1 17 15 17H5C3.9 17 3 17.9 3 19V21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>
                <circle cx="9" cy="7" r="4" stroke="currentColor" stroke-width="1.5" fill="none"/>
                <path d="M23 21V19C23 17.9 22.1 17 21 17" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>
                <circle cx="19" cy="5" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/>
              </svg>
            </div>
            <span class="feature-index">03</span><h3>Decisions that move</h3>
            <p>Make approvals visible, keep people aligned, and get from first draft to done faster.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="cta">
      <div class="cta-inner">
        <div class="cta-kicker">Your next review starts here</div>
        <h2>Make space for<br /><em>better work.</em></h2>
        <p>Step into a workspace designed for clarity, collaboration, and creative momentum.</p>
        <router-link to="/login" class="btn-primary">Sign in to AssetFlow <span aria-hidden="true">-&gt;</span></router-link>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
}

/* Hero Section */
.hero {
  display: flex;
  max-width: 1200px;
  margin: 0 auto;
  padding: 80px 24px;
  align-items: center;
  gap: 60px;
  min-height: calc(100vh - 64px);
}

.hero-content {
  flex: 1;
  max-width: 540px;
}

.hero-badge {
  display: inline-flex;
  padding: 6px 16px;
  background: #f5f3ff;
  color: #6366f1;
  font-size: 13px;
  font-weight: 600;
  border-radius: 20px;
  margin-bottom: 24px;
}

.hero-title {
  font-size: 48px;
  font-weight: 800;
  line-height: 1.1;
  color: #1f2937;
  letter-spacing: -1px;
  margin-bottom: 20px;
}

.hero-subtitle {
  font-size: 18px;
  color: #6b7280;
  line-height: 1.7;
  margin-bottom: 32px;
}

.hero-actions {
  display: flex;
  gap: 12px;
  margin-bottom: 48px;
}

.btn-primary {
  display: inline-flex;
  align-items: center;
  padding: 14px 32px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  text-decoration: none;
  font-size: 15px;
  font-weight: 600;
  border-radius: 10px;
  transition: all 0.2s;
}

.btn-primary:hover {
  box-shadow: 0 6px 20px rgba(102, 126, 234, 0.4);
  transform: translateY(-2px);
}

.btn-secondary {
  display: inline-flex;
  align-items: center;
  padding: 14px 32px;
  background: white;
  color: #1f2937;
  text-decoration: none;
  font-size: 15px;
  font-weight: 600;
  border-radius: 10px;
  border: 1.5px solid #e5e7eb;
  transition: all 0.2s;
}

.btn-secondary:hover {
  border-color: #d1d5db;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
}

.hero-stats {
  display: flex;
  align-items: center;
  gap: 24px;
}

.stat {
  display: flex;
  flex-direction: column;
}

.stat-number {
  font-size: 22px;
  font-weight: 700;
  color: #1f2937;
}

.stat-label {
  font-size: 13px;
  color: #9ca3af;
}

.stat-divider {
  width: 1px;
  height: 40px;
  background: #e5e7eb;
}

/* Hero Visual */
.hero-visual {
  flex: 1;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 400px;
}

.hero-card {
  width: 260px;
  background: white;
  border-radius: 16px;
  border: 1px solid #f0f0f0;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.06);
  overflow: hidden;
  position: absolute;
}

.card-1 {
  transform: rotate(-6deg);
  z-index: 2;
  top: 40px;
}

.card-2 {
  transform: rotate(6deg);
  z-index: 1;
  bottom: 40px;
  opacity: 0.85;
}

.card-header {
  display: flex;
  gap: 6px;
  padding: 12px 16px;
  background: #f9fafb;
  border-bottom: 1px solid #f0f0f0;
}

.card-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #e5e7eb;
}

.card-body {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.card-row {
  height: 10px;
  background: #f3f4f6;
  border-radius: 4px;
  width: 100%;
}

.card-row.short {
  width: 60%;
}

.card-image {
  height: 80px;
  background: linear-gradient(135deg, #ede9fe 0%, #e0e7ff 100%);
  border-radius: 8px;
  margin: 4px 0;
}

.card-status {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  width: fit-content;
}

.card-status.approved {
  background: #ecfdf5;
  color: #059669;
}

.card-status.pending {
  background: #fffbeb;
  color: #d97706;
}

.hero-shape {
  position: absolute;
  border-radius: 50%;
  z-index: 0;
}

.shape-1 {
  width: 300px;
  height: 300px;
  background: radial-gradient(circle, rgba(102, 126, 234, 0.08) 0%, transparent 70%);
  top: -60px;
  right: 40px;
}

.shape-2 {
  width: 200px;
  height: 200px;
  background: radial-gradient(circle, rgba(118, 75, 162, 0.06) 0%, transparent 70%);
  bottom: 0;
  left: 40px;
}

/* Features */
.features {
  background: #f9fafb;
  padding: 100px 24px;
}

.features-inner {
  max-width: 1100px;
  margin: 0 auto;
  text-align: center;
}

.section-label {
  display: inline-flex;
  padding: 6px 14px;
  background: #f5f3ff;
  color: #6366f1;
  font-size: 12px;
  font-weight: 600;
  border-radius: 20px;
  text-transform: uppercase;
  letter-spacing: 1px;
  margin-bottom: 16px;
}

.section-title {
  font-size: 36px;
  font-weight: 700;
  color: #1f2937;
  margin-bottom: 48px;
  line-height: 1.2;
}

.features-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
}

.feature-card {
  background: white;
  padding: 32px;
  border-radius: 16px;
  text-align: left;
  border: 1px solid #f3f4f6;
  transition: all 0.2s;
}

.feature-card:hover {
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.06);
  transform: translateY(-2px);
}

.feature-icon {
  width: 48px;
  height: 48px;
  background: var(--icon-bg);
  color: var(--icon-color);
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
}

.feature-card h3 {
  font-size: 18px;
  font-weight: 700;
  color: #1f2937;
  margin-bottom: 12px;
}

.feature-card p {
  font-size: 14px;
  color: #6b7280;
  line-height: 1.7;
}

/* CTA */
.cta {
  padding: 100px 24px;
  text-align: center;
}

.cta-inner {
  max-width: 600px;
  margin: 0 auto;
}

.cta h2 {
  font-size: 36px;
  font-weight: 700;
  color: #1f2937;
  margin-bottom: 16px;
}

.cta p {
  font-size: 18px;
  color: #6b7280;
  margin-bottom: 32px;
}

/* Responsive */
@media (max-width: 900px) {
  .hero {
    flex-direction: column;
    padding: 48px 24px;
    text-align: center;
  }

  .hero-title {
    font-size: 36px;
  }

  .hero-actions {
    justify-content: center;
  }

  .hero-stats {
    justify-content: center;
  }

  .hero-visual {
    display: none;
  }

  .features-grid {
    grid-template-columns: 1fr;
  }
}

/* Refined landing page system */
.home {
  --ink: #1d2a24;
  --muted: #52635a;
  --paper: #f1eee7;
  --blue: #0b57c9;
  background: var(--paper);
  color: var(--ink);
  font-family: 'Quicksand', sans-serif;
}

.site-header {
  align-items: center;
  display: flex;
  height: 86px;
  flex-shrink: 0;
  justify-content: space-between;
  margin: 0 auto;
  max-width: 1240px;
  padding: 26px 32px;
  width: 100%;
}

.brand { align-items: center; color: var(--ink); display: flex; gap: 11px; text-decoration: none; }
.brand-mark { align-items: center; background: var(--blue); color: #fff; display: flex; font-size: 17px; font-weight: 800; height: 34px; justify-content: center; width: 34px; }
.brand strong { display: block; font-size: 17px; font-weight: 800; }
.brand small { color: #64736b; display: block; font-size: 9px; font-weight: 700; letter-spacing: 1px; margin-top: 2px; text-transform: uppercase; }
.site-nav { align-items: center; display: flex; gap: 28px; }
.site-nav a { color: var(--muted); font-size: 13px; font-weight: 700; text-decoration: none; }
.site-nav a:hover { color: var(--blue); }
.site-nav .nav-login { border-bottom: 1px solid var(--ink); color: var(--ink); padding-bottom: 4px; }
.nav-login span { color: var(--blue); margin-left: 5px; }

.hero { align-items: center; display: grid; gap: 70px; grid-template-columns: minmax(0, 0.85fr) minmax(480px, 1.15fr); max-width: 1240px; min-height: calc(100vh - 86px); padding: 48px 32px 70px; }
.hero-content { max-width: 510px; }
.hero-badge { align-items: center; background: #e5ebe4; border: 1px solid #cbd7cc; border-radius: 0; color: #405249; font-size: 10px; font-weight: 800; gap: 8px; letter-spacing: 1.2px; margin-bottom: 25px; padding: 8px 11px; text-transform: uppercase; }
.hero-badge span { background: #1da681; border-radius: 50%; height: 6px; width: 6px; }
.hero-title { color: var(--ink); font-size: clamp(48px, 5.5vw, 76px); font-weight: 600; letter-spacing: 0; line-height: .98; margin-bottom: 25px; }
.hero-title em, .section-title em, .cta h2 em { color: var(--blue); font-family: Georgia, 'Times New Roman', serif; font-weight: 400; }
.hero-subtitle { color: var(--muted); font-size: 16px; line-height: 1.7; margin-bottom: 31px; max-width: 430px; }
.hero-actions { align-items: center; display: flex; gap: 15px; margin-bottom: 50px; }
.btn-primary { background: var(--blue); border-radius: 2px; box-shadow: 7px 7px 0 rgba(1, 82, 204, .12); font-size: 13px; padding: 16px 20px; }
.btn-primary:hover { background: #003f9e; box-shadow: 4px 4px 0 rgba(1, 82, 204, .18); transform: translate(2px, 2px); }
.btn-primary span { margin-left: 12px; }
.btn-secondary { background: transparent; border: 0; border-bottom: 1px solid #7f9185; border-radius: 0; color: var(--ink); font-size: 13px; padding: 10px 0; }
.btn-secondary:hover { border-color: var(--blue); box-shadow: none; }
.hero-stats { gap: 22px; }
.stat-number { color: var(--ink); font-size: 25px; font-weight: 700; }
.stat-number span { color: var(--blue); }
.stat-label { color: #87928b; font-size: 10px; font-weight: 700; letter-spacing: .5px; text-transform: uppercase; }
.stat-divider { background: #d6ddd7; height: 34px; }

.hero-visual { min-height: 460px; }
.board-window { background: #fffdf8; border: 1px solid #ccd6ce; box-shadow: 20px 22px 0 rgba(29, 42, 36, .11); max-width: 620px; overflow: hidden; transform: rotate(2deg); width: 100%; }
.board-topbar { align-items: center; border-bottom: 1px solid #e6e9e3; color: #87928b; display: flex; font-size: 9px; font-weight: 700; justify-content: space-between; letter-spacing: .5px; padding: 15px 18px; }
.board-brand { color: var(--blue); font-size: 10px; letter-spacing: 1.5px; }
.board-avatar { align-items: center; background: #d8e5f0; border-radius: 50%; color: var(--blue); display: flex; font-size: 8px; height: 25px; justify-content: center; width: 25px; }
.board-body { display: flex; min-height: 390px; }
.board-sidebar { border-right: 1px solid #e6e9e3; display: flex; flex-direction: column; gap: 18px; padding: 24px 17px; width: 65px; }
.sidebar-line { background: #d9dfd9; height: 6px; width: 25px; }
.sidebar-line.active { background: var(--blue); height: 20px; }
.sidebar-line.short { margin-top: auto; width: 18px; }
.board-content { flex: 1; padding: 28px; }
.board-heading { align-items: flex-end; display: flex; justify-content: space-between; margin-bottom: 22px; }
.board-heading small { color: #a0aaa3; display: block; font-size: 8px; font-weight: 800; letter-spacing: 1px; margin-bottom: 5px; }
.board-heading strong { font-size: 23px; font-weight: 600; }
.board-heading i { color: #a1aaa4; font-style: normal; letter-spacing: 3px; }
.board-grid { display: grid; gap: 12px; grid-template-columns: 1.35fr 1fr; grid-template-rows: 142px 100px; }
.asset-tile { overflow: hidden; position: relative; }
.asset-tile-main { background: #d3dfd5; grid-row: span 2; }
.asset-tile-small { background: #d8e5f0; }
.asset-tile-small.pale { background: #ead8bc; }
.asset-label { color: rgba(23, 35, 30, .65); font-size: 8px; font-weight: 800; left: 11px; letter-spacing: .7px; position: absolute; text-transform: uppercase; top: 10px; z-index: 2; }
.asset-sun { background: #f2b35e; border-radius: 50%; height: 150px; position: absolute; right: -24px; top: -42px; width: 150px; }
.asset-copy { bottom: 15px; color: #16352c; font-size: 19px; left: 15px; line-height: .94; position: absolute; }
.asset-copy b { color: #00649d; font-family: Georgia, 'Times New Roman', serif; font-size: 28px; font-weight: 400; }
.asset-comment { align-items: center; background: var(--blue); border: 3px solid #d1ddd4; border-radius: 50%; color: white; display: flex; font-size: 9px; height: 27px; justify-content: center; position: absolute; right: 10px; top: 34px; width: 27px; }
.asset-shape { background: #ef967e; border-radius: 50% 50% 0 50%; bottom: -23px; height: 100px; position: absolute; right: -14px; transform: rotate(-25deg); width: 100px; }
.asset-status { bottom: 10px; font-size: 8px; font-weight: 800; left: 11px; padding-left: 11px; position: absolute; text-transform: uppercase; }
.asset-status::before { border-radius: 50%; content: ''; height: 6px; left: 0; position: absolute; top: 2px; width: 6px; }
.asset-status.approved { color: #087c60; }.asset-status.approved::before { background: #1da681; }
.asset-status.review { color: #9b6711; }.asset-status.review::before { background: #e2a52c; }

.features { background: #fffefa; border-top: 1px solid #e4e8e2; padding: 105px 32px; }
.features-inner { max-width: 1120px; text-align: left; }
.section-intro { align-items: flex-end; display: flex; justify-content: space-between; margin-bottom: 55px; }
.section-label { background: transparent; border-left: 3px solid var(--blue); border-radius: 0; color: var(--blue); font-size: 10px; letter-spacing: 1.3px; margin: 0 0 11px; padding: 0 0 0 10px; }
.section-title { color: var(--ink); font-size: 44px; font-weight: 600; letter-spacing: 0; line-height: 1; margin: 0; }
.section-intro > p { color: var(--muted); font-size: 14px; line-height: 1.7; margin: 0; max-width: 260px; }
.features-grid { gap: 0; grid-template-columns: repeat(3, 1fr); }
.feature-card { background: transparent; border: 0; border-left: 1px solid #dce2dc; border-radius: 0; padding: 0 36px; }
.feature-card:first-child { border-left: 0; padding-left: 0; }
.feature-card:hover { box-shadow: none; transform: none; }
.feature-icon { background: #e1ebf4; border-radius: 0; color: var(--blue); height: 42px; margin-bottom: 21px; width: 42px; }
.feature-index { color: #a7b0aa; display: block; font-size: 10px; font-weight: 800; letter-spacing: 1px; margin-bottom: 12px; }
.feature-card h3 { color: var(--ink); font-size: 18px; margin-bottom: 10px; }
.feature-card p { color: var(--muted); font-size: 13px; line-height: 1.7; }
.cta { background: #dce8f1; padding: 110px 32px; }
.cta-inner { max-width: 630px; }
.cta-kicker { color: var(--blue); font-size: 10px; font-weight: 800; letter-spacing: 1.5px; margin-bottom: 18px; text-transform: uppercase; }
.cta h2 { color: var(--ink); font-size: 52px; font-weight: 600; line-height: 1; margin-bottom: 18px; }
.cta p { color: var(--muted); font-size: 15px; line-height: 1.7; margin: 0 auto 30px; max-width: 360px; }

@media (max-width: 900px) {
  .site-header { padding: 22px 24px; }
  .hero { display: flex; gap: 45px; min-height: auto; padding: 60px 24px 82px; text-align: left; }
  .hero-content { max-width: 600px; }
  .hero-visual { display: flex; min-height: 340px; width: 100%; }
  .board-window { transform: rotate(1deg); }
  .section-intro { align-items: flex-start; flex-direction: column; gap: 22px; }
  .section-intro > p { max-width: 400px; }
  .features-grid { grid-template-columns: 1fr; }
  .feature-card, .feature-card:first-child { border-left: 0; border-top: 1px solid #dce2dc; padding: 28px 0; }
  .feature-card:first-child { border-top: 0; padding-top: 0; }
}

@media (max-width: 540px) {
  .site-nav { gap: 15px; }
  .site-nav a:first-child { display: none; }
  .hero { padding-top: 42px; }
  .hero-title { font-size: 48px; }
  .hero-actions { align-items: flex-start; flex-direction: column; }
  .hero-stats { gap: 12px; justify-content: space-between; }
  .stat-number { font-size: 20px; }
  .stat-label { font-size: 8px; }
  .hero-visual { min-height: 280px; }
  .board-body { min-height: 270px; }
  .board-sidebar { padding: 18px 10px; width: 42px; }
  .board-content { padding: 18px 12px; }
  .board-heading strong { font-size: 17px; }
  .board-grid { grid-template-rows: 102px 72px; }
  .asset-copy { font-size: 14px; }.asset-copy b { font-size: 21px; }
  .features, .cta { padding-left: 24px; padding-right: 24px; }
  .section-title { font-size: 37px; }.cta h2 { font-size: 43px; }
}
</style>