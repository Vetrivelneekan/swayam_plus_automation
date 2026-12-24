pipeline {
  agent any

  options {
    timestamps()
    timeout(time: 45, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  parameters {
    choice(name: 'SUITE', choices: ['e2e', 'partner', 'employer', 'learner'], description: 'Endpoint suite to execute')
    choice(name: 'ENV_NAME', choices: ['preprod', 'staging'], description: 'Target environment')
  }

  environment {
    CI = 'true'
    HEADLESS = 'true'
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

    stage('Type Check') {
      steps {
        sh 'npm run typecheck'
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
