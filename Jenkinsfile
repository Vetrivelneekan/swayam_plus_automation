pipeline {
  agent any

  options {
    timestamps()
    timeout(time: 45, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  parameters {
    choice(name: 'SUITE', choices: ['ctc:smoke', 'api:smoke', 'ctc', 'ctc:sanity', 'ctc:regression', 'partner', 'employer', 'learner', 'e2e', 'prod:verify'], description: 'Endpoint suite to execute')
    choice(name: 'ENV_NAME', choices: ['preprod', 'staging', 'production-readonly'], description: 'Target environment')
  }

  environment {
    CI = 'true'
    HEADLESS = 'true'
    CUSTOM_HTML_REPORT = 'false'
    INTERACTIVE_2FA = 'false'
    APP_ENV = "${params.ENV_NAME}"
    WORKERS = '1'
    BASE_URL = credentials('swayam-base-url')
    MAILPIT_URL = credentials('swayam-mailpit-url')
    MAILPIT_USER = credentials('swayam-mailpit-user')
    MAILPIT_PASSWORD = credentials('swayam-mailpit-password')
    STATIC_ADMIN_EMAIL = credentials('swayam-admin-email')
    TOTP_SECRET_PARTNER = credentials('swayam-totp-partner')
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

    stage('Type Check & TC Mapping Audit') {
      steps {
        sh 'npm run typecheck'
        sh 'npm run tc:audit'
      }
    }

    stage('API Contract Smoke') {
      steps {
        sh 'npm run api:smoke'
      }
    }

    stage('Run Selected Endpoint') {
      steps {
        sh "npm run ${params.SUITE} -- --headless --no-open"
      }
    }
  }

  post {
    always {
      archiveArtifacts artifacts: 'reports/ctc-coverage-latest.csv,reports/ctc-coverage-latest.json,reports/swayam-summary-latest.json,playwright-report/**/*,test-results/**/*', allowEmptyArchive: true
      publishHTML(target: [
        allowMissing: true,
        alwaysLinkToLastBuild: true,
        keepAll: true,
        reportDir: 'playwright-report',
        reportFiles: 'index.html',
        reportName: 'SWAYAM Plus Playwright HTML & TC Coverage Report'
      ])
    }
  }
}
