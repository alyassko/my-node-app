$ErrorActionPreference = 'Stop'
$certPath = Join-Path $PSScriptRoot 'certs'
New-Item -ItemType Directory -Force -Path $certPath | Out-Null
$key = [System.Security.Cryptography.RSA]::Create(2048)
$request = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
    'CN=localhost', $key, [System.Security.Cryptography.HashAlgorithmName]::SHA256,
    [System.Security.Cryptography.RSASignaturePadding]::Pkcs1
)
$names = [System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
$names.AddDnsName('localhost')
$names.AddIpAddress([System.Net.IPAddress]::Loopback)
$request.CertificateExtensions.Add($names.Build())
$cert = $request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-1), [DateTimeOffset]::UtcNow.AddDays(30))
try {
    [IO.File]::WriteAllText((Join-Path $certPath 'cert.pem'), $cert.ExportCertificatePem())
    [IO.File]::WriteAllText((Join-Path $certPath 'key.pem'), $key.ExportPkcs8PrivateKeyPem())
    Write-Output 'Certificate saved to certs/'
} finally {
    $cert.Dispose()
    $key.Dispose()
}
