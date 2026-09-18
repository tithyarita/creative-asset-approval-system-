<script setup>
import { RouterLink } from 'vue-router'
</script>

<template>
  <div class="home">
    <section class="hero">
      <div class="hero-content">
        <div class="hero-badge">Creative Asset Approval System</div>
        <h1 class="hero-title">Streamline Your<br/>Creative Approvals</h1>
        <p class="hero-subtitle">
          A modern platform for managing, reviewing, and approving creative assets.
          Collaborate with your team in real-time.
        </p>
        <div class="hero-actions">
          <router-link to="/login" class="btn-primary">Sign In to Workspace</router-link>
          <router-link to="/about" class="btn-secondary">Learn More</router-link>
        </div>
        <div class="hero-stats">
          <div class="stat">
            <span class="stat-number">10k+</span>
            <span class="stat-label">Assets Approved</span>
          </div>
          <div class="stat-divider"></div>
          <div class="stat">
            <span class="stat-number">500+</span>
            <span class="stat-label">Active Teams</span>
          </div>
          <div class="stat-divider"></div>
          <div class="stat">
            <span class="stat-number">99.9%</span>
            <span class="stat-label">Uptime</span>
          </div>
        </div>
      </div>
      <div class="hero-visual">
        <div class="hero-card card-1">
          <div class="card-header">
            <div class="card-dot"></div>
            <div class="card-dot"></div>
            <div class="card-dot"></div>
          </div>
          <div class="card-body">
            <div class="card-row"></div>
            <div class="card-row short"></div>
            <div class="card-image"></div>
            <div class="card-status approved">
              <svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="8" fill="#10b981"/><path d="M5 8L7 10L11 6" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
              <span>Approved</span>
            </div>
          </div>
        </div>
        <div class="hero-card card-2">
          <div class="card-header">
            <div class="card-dot"></div>
            <div class="card-dot"></div>
            <div class="card-dot"></div>
          </div>
          <div class="card-body">
            <div class="card-row"></div>
            <div class="card-row short"></div>
            <div class="card-image"></div>
            <div class="card-status pending">
              <svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="8" fill="#f59e0b"/><path d="M8 5V8L10 10" stroke="white" stroke-width="2" stroke-linecap="round" fill="none"/></svg>
              <span>Pending Review</span>
            </div>
          </div>
        </div>
        <div class="hero-shape shape-1"></div>
        <div class="hero-shape shape-2"></div>
      </div>
    </section>

    <section class="features">
      <div class="features-inner">
        <div class="section-label">Features</div>
        <h2 class="section-title">Everything you need to manage approvals</h2>
        <div class="features-grid">
          <div class="feature-card">
            <div class="feature-icon" style="--icon-bg: #ede9fe; --icon-color: #6366f1;">
              <svg viewBox="0 0 24 24" width="24" height="24">
                <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>
                <path d="M14 2V8H20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>
                <path d="M9 15L11 17L15 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
            <h3>Asset Management</h3>
            <p>Upload, organize, and version your creative assets in one centralized location.</p>
          </div>
          <div class="feature-card">
            <div class="feature-icon" style="--icon-bg: #fce7f3; --icon-color: #ec4899;">
              <svg viewBox="0 0 24 24" width="24" height="24">
                <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
                <path d="M2 17L12 22L22 17" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
                <path d="M2 12L12 17L22 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
              </svg>
            </div>
            <h3>Approval Workflows</h3>
            <p>Create custom approval chains and automate the review process.</p>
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
            <h3>Team Collaboration</h3>
            <p>Real-time comments, annotations, and feedback directly on assets.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="cta">
      <div class="cta-inner">
        <h2>Ready to simplify your creative approvals?</h2>
        <p>Join thousands of teams already using Creative Asset Approval System.</p>
        <router-link to="/register" class="btn-primary">Create Your Account</router-link>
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
</style>