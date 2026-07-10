# Porta do Servidor
$port = 8080

# Obter o endereço IP local ativo do computador
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { 
    $_.IPAddress -notlike "127.*" -and 
    $_.IPAddress -notlike "169.254.*" -and 
    $_.InterfaceAlias -notlike "*Loopback*" 
} | Select-Object -First 1).IPAddress

if (-not $ip) { 
    $ip = "127.0.0.1" 
}

# Inicializa o TcpListener para escutar em todas as interfaces de rede (0.0.0.0) na porta especificada
# Isso evita o erro de permissão (Acesso Negado) do HttpListener no Windows.
$listener = New-Object System.Net.Sockets.TcpListener ([System.Net.IPAddress]::Any), $port

try {
    $listener.Start()
} catch {
    Write-Host "Porta 8080 em uso, tentando porta alternada 8081..." -ForegroundColor Yellow
    $port = 8081
    $listener = New-Object System.Net.Sockets.TcpListener ([System.Net.IPAddress]::Any), $port
    try {
        $listener.Start()
    } catch {
        Write-Host "Erro crítico: Não foi possível abrir as portas 8080 ou 8081." -ForegroundColor Red
        Exit
    }
}

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "      SERVIDOR TOMA ZÉ ATIVO E CONFIGURADO COM SUCESSO!" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host ""
Write-Host "👉 NO SEU CELULAR (Conectado no mesmo Wi-Fi):"
Write-Host "   Acesse este endereço no navegador (Chrome/Safari):"
Write-Host "   http://$($ip):$port/" -ForegroundColor Green -BackgroundColor Black
Write-Host ""
Write-Host "👉 NO COMPUTADOR:"
Write-Host "   Acesse: http://localhost:$port/" -ForegroundColor Cyan
Write-Host "----------------------------------------------------------"
Write-Host "Pressione Ctrl + C no terminal para parar o servidor."
Write-Host "==========================================================" -ForegroundColor Green
Write-Host ""

$baseDir = (Get-Location).Path
$buffer = New-Object Byte[] 8192

while ($true) {
    try {
        # Aguarda uma conexão
        $client = $listener.AcceptTcpClient()
        $stream = $client.GetStream()
        
        # Lê a requisição HTTP básica
        $bytesRead = $stream.Read($buffer, 0, $buffer.Length)
        if ($bytesRead -gt 0) {
            $requestStr = [System.Text.Encoding]::UTF8.GetString($buffer, 0, $bytesRead)
            
            # Extrai o caminho da requisição GET
            if ($requestStr -match "GET ([^\s\?]+)") {
                $urlPath = $Matches[1]
                if ($urlPath -eq "/") { 
                    $urlPath = "/index.html" 
                }
                
                # Decodificação básica de URL (ex: substituir %20 por espaço)
                $urlPath = $urlPath.Replace("%20", " ")
                
                # Resolução do caminho físico no disco
                $filePath = Join-Path $baseDir $urlPath
                $filePath = [System.IO.Path]::GetFullPath($filePath)
                
                # Prevenir acesso fora da pasta do projeto (segurança)
                if ($filePath.StartsWith($baseDir) -and (Test-Path $filePath -PathType Leaf)) {
                    $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
                    $mimeType = switch ($ext) {
                        ".html" { "text/html; charset=utf-8" }
                        ".css"  { "text/css; charset=utf-8" }
                        ".js"   { "application/javascript; charset=utf-8" }
                        ".jpg"  { "image/jpeg" }
                        ".jpeg" { "image/jpeg" }
                        ".png"  { "image/png" }
                        ".webp" { "image/webp" }
                        default { "application/octet-stream" }
                    }
                    
                    # Carrega e envia o arquivo
                    $fileBytes = [System.IO.File]::ReadAllBytes($filePath)
                    $header = "HTTP/1.1 200 OK`r`nContent-Type: $mimeType`r`nContent-Length: $($fileBytes.Length)`r`nAccess-Control-Allow-Origin: *`r`nConnection: close`r`n`r`n"
                    $headerBytes = [System.Text.Encoding]::UTF8.GetBytes($header)
                    
                    $stream.Write($headerBytes, 0, $headerBytes.Length)
                    $stream.Write($fileBytes, 0, $fileBytes.Length)
                } else {
                    # Arquivo não encontrado (404)
                    $errResponse = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain`r`nConnection: close`r`n`r`nArquivo Nao Encontrado"
                    $errBytes = [System.Text.Encoding]::UTF8.GetBytes($errResponse)
                    $stream.Write($errBytes, 0, $errBytes.Length)
                }
            }
        }
        $stream.Close()
        $client.Close()
    } catch {
        # Captura e ignora erros de desconexão repentina de clientes móveis
    }
}
