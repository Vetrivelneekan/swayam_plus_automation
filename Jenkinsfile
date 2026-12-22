pipeline {
  agent any

  options {
    timestamps()
    timeout(time: 45, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  parameters {
    choice(name: 'SUITE', choices: ['smoke', 'api', 'regression', 'e2e', 'all'], description: 'Suite to execute')
    choice(name: 'ENV_NAME', choices: ['preprod', 'staging'], description: 'Target environment')
    string(name: 'WORKERS', defaultValue: '2', description: 'Playwright worker count (independent suites)')
  }

  environment {
    CI = 'true'
    HEADLESS = 'true'
    INTERACTIVE_2FA = 'false'
    APP_ENV = "${params.ENV_NAME}"
    WORKERS = "${params.WORKERS}"
    BASE_URL = credentials('swayam-base-url')
    MAILPIT_URL = credentials('swayam-mailpit-url')
    MAILPIT_USER = credentials('swayam-mailpit-user')
    MAILPIT_PASSWORD = credentials('swayam-mailpit-password')
    STATIC_ADMIN_EMAIL = credentials('swayam-admin-email')
    TOTP_SECRET_PARTNER = credentials('swayam-totp-partner')
    TOTP_SECRET_NODAL = credentials('swayam-totp-nodal')
    TOTP_SECRET_PIC = credentials('swayam-totp-pic')
    TOTP_SECRET_EMPLOYER = credentials('swayam-totp-employer')
    TOTP_SECRET_ADMIN = credentials('swayam-totp-admin')
  }

  stages {
    stage('Install Dependencies') {
      steps {
        sh 'npm ci'
        sh 'npx playwright install --with-deps chromium'
      }
    }

    stage('Type Check') {
      steps {
        sh 'npm run typecheck'
      }
    }

    stage('Run Selected Suite') {
      steps {
        script {
          switch (params.SUITE) {
            case 'smoke':
              sh 'npm run test:smoke'
              break
            case 'api':
              sh 'npm run test:api'
              break
            case 'regression':
              sh 'npm run test:regression'
              break
            case 'e2e':
              sh 'npm run test:e2e'
              break
            case 'all':
              sh 'npm run test:api'
              sh 'npm run test:smoke'
              sh 'npm run test:regression'
              sh 'npm run test:e2e'
              break
          }
        }
      }
    }
  }

  post {
    always {
      archiveArtifacts artifacts: 'reports/**/*,playwright-report/**/*,test-results/**/*', allowEmptyArchive: true
      publishHTML(target: [
        allowMissing: true,
        alwaysLinkToLastBuild: true,
        keepAll: true,
        reportDir: 'reports',
        reportFiles: 'swayam-summary-latest.html',
        reportName: 'SWAYAM Plus Custom QA Report'
      ])
    }
  }
}
